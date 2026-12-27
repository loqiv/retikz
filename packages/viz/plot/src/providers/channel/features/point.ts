import type { IRShapeValue } from '@retikz/core';
import { BuiltinDataScale, FieldMeasurementType } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition, ChannelBindingContext, ChannelResolution } from '../../../contract';
import { defineChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { LegendForm } from '../../../shared';
import { PLOT_SHAPE_PALETTE } from '../../theme';

/** size 通道自动半径映射的默认最大值 */
export const SIZE_MAX_RADIUS = 20;

/** size 通道最小半径（px，user units；对齐散点默认直径 10 量级）；core 换算细节，不外泄 IR */
const SIZE_MIN_RADIUS = 2;

const SIZE_RANGE = [SIZE_MIN_RADIUS, SIZE_MAX_RADIUS] as const;

const isNonNegative = (value: number): boolean => value >= 0;

const isValidShapeName = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const parseBooleanChannelValue = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value;
  switch (value) {
    case 'true':
      return true;
    case 'false':
      return false;
    default:
      return undefined;
  }
};

const cloneShapeValue = (shape: IRShapeValue): IRShapeValue =>
  typeof shape === 'string' ? shape : structuredClone(shape);

/** 绑定 `size` 通道为逐行半径；未指定比例尺时要求非负连续字段并按 `sqrt` 映射到 `[SIZE_MIN_RADIUS, SIZE_MAX_RADIUS]`，全为 0 时回落到 `SIZE_MIN_RADIUS` */
const bindSizeChannel = (ctx: ChannelBindingContext): ChannelResolution<number> => {
  if (ctx.scale !== undefined) {
    return ctx.mapping.numeric({ range: SIZE_RANGE, validateValue: isNonNegative });
  }
  const nonNegative = ctx.dataView.rows
    .map(ctx.read)
    .filter((value): value is number => isFiniteNumber(value) && value >= 0);
  const maximum = nonNegative.reduce((max, value) => Math.max(max, value), 0);
  const fieldType = ctx.fieldType ?? (nonNegative.length > 0 ? FieldMeasurementType.Continuous : undefined);
  const effective =
    fieldType === undefined &&
    ctx.dataView.rows.some(row => {
      const value = ctx.read(row);
      return typeof value === 'number' ? isFiniteNumber(value) : value != null;
    })
      ? ctx.inferFieldType()
      : fieldType;
  if (effective !== undefined && effective !== FieldMeasurementType.Continuous) {
    throw new RetikzPlotError('size requires a continuous field');
  }
  const result = ctx.mapping.numeric({
    defaultScale: {
      type: BuiltinDataScale.Sqrt,
      domain: [0, maximum],
      range: [SIZE_MIN_RADIUS, maximum === 0 ? SIZE_MIN_RADIUS : SIZE_MAX_RADIUS],
    },
    validateInput: raw => raw >= 0,
    validateValue: isNonNegative,
  });
  if (result.descriptor !== undefined) result.descriptor.fieldType = effective;
  return result;
};

/** 绑定 `shape` 通道为逐行形状名称；未指定比例尺时要求分类字段并按定义域顺序循环取用当前形状调色板 */
const bindShapeChannel = (ctx: ChannelBindingContext): ChannelResolution<IRShapeValue> => {
  if (ctx.scale !== undefined) {
    const operation = ctx.scale;
    const rawValues = ctx.dataView.rows.map(ctx.read);
    const orderedDomain =
      ctx.fieldOrder === undefined || ('domain' in operation && operation.domain !== undefined)
        ? undefined
        : ctx.mapping.categoryDomain(rawValues, ctx.fieldOrder);
    const effectiveOperation =
      orderedDomain !== undefined && operation.type === BuiltinDataScale.Ordinal
        ? { ...operation, domain: [...orderedDomain] }
        : operation;
    const mapping = ctx.mapping.attribute({
      operation: effectiveOperation,
      values: rawValues.map(value => (typeof value === 'string' || typeof value === 'number' ? value : null)),
    });
    function assertShapeScaleValue(value: number | string | undefined): asserts value is string | undefined {
      if (value === undefined) return;
      if (!isValidShapeName(value)) {
        throw new RetikzPlotError(`shape scale "${operation.name}" must produce supported shape names`);
      }
    }
    for (const value of mapping.range) assertShapeScaleValue(value);
    return {
      evaluate: row => {
        const value = ctx.read(row);
        if (value === undefined || value === null) return undefined;
        const mapped = mapping.map(typeof value === 'string' || typeof value === 'number' ? value : null);
        return isValidShapeName(mapped) ? mapped : undefined;
      },
      descriptor: {
        channel: 'shape',
        scaleType: operation.type,
        scaleName: operation.name,
        domain: mapping.domain,
        range:
          mapping.thresholds === undefined
            ? mapping.domain.map(value => {
                const mapped = mapping.map(value);
                assertShapeScaleValue(mapped);
                return mapped ?? '';
              })
            : mapping.range,
        field: ctx.field,
        mapping,
      },
    };
  }

  if (ctx.fieldType !== undefined && ctx.fieldType !== FieldMeasurementType.Categorical) {
    throw new RetikzPlotError(
      `plot: shape channel field "${ctx.field}" is ${ctx.fieldType}; shape requires a categorical field`,
    );
  }

  const domain = ctx.mapping.categoryDomain();
  const palette = ctx.mapping.palette?.shape ?? PLOT_SHAPE_PALETTE;
  const shapes = domain.map((_, index) => cloneShapeValue(palette[index % palette.length]));
  const shapeByCategory = new Map(domain.map((category, index) => [category, shapes[index]] as const));

  return {
    evaluate: row => {
      const value = ctx.read(row);
      return typeof value === 'string' || typeof value === 'number' ? shapeByCategory.get(value) : undefined;
    },
    descriptor: {
      channel: 'shape',
      scaleType: BuiltinDataScale.Ordinal,
      domain,
      range: shapes,
      field: ctx.field,
      fieldType: ctx.fieldType,
    },
  };
};

/** 仅面向节点图元的内置视觉通道（`dashed`、`size`、`shape`） */
export const POINT_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<boolean>({
    channel: 'dashed',
    bind: ctx => ctx.mapping.direct({ parse: parseBooleanChannelValue }),
    deliver: {
      node: (node, value) => {
        node.style = { ...node.style, dashed: value };
      },
    },
  }),
  defineChannel<number>({
    channel: 'size',
    legend: LegendForm.Size,
    bind: bindSizeChannel,
    deliver: {
      node: (node, value) => {
        node.layout = { ...node.layout, minimumSize: value * Math.SQRT2 };
      },
    },
  }),
  defineChannel<IRShapeValue>({
    channel: 'shape',
    legend: LegendForm.Symbol,
    bind: bindShapeChannel,
    deliver: {
      node: (node, value) => {
        node.shape = cloneShapeValue(value);
      },
    },
  }),
];
