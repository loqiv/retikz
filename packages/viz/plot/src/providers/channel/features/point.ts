import type { IRShapeValue } from '@retikz/core';
import { BuiltinDataScale, FieldMeasurementType, inferFieldType, readFieldPath } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition, ChannelDefinitionResolveContext, ChannelResolution } from '../../../contract';
import { channelField, channelScale, defineChannel, LegendForm } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotChannel } from '../../../schemas';
import { PLOT_SHAPE_PALETTE } from '../../theme';
import {
  booleanChannelValue,
  createMarkValueResolver,
  reportChannelRowFailure,
  resolveNumericChannel,
} from '../_shared';

/** size 通道自动半径映射的默认最大值 */
export const SIZE_MAX_RADIUS = 20;

/** size 通道最小半径（px，user units；对齐散点默认直径 10 量级）；core 换算细节，不外泄 IR */
const SIZE_MIN_RADIUS = 2;

const SIZE_OUTPUT = { outputKind: 'number', range: [SIZE_MIN_RADIUS, SIZE_MAX_RADIUS] } as const;

const isValidShapeName = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const cloneShapeValue = (shape: IRShapeValue): IRShapeValue =>
  typeof shape === 'string' ? shape : structuredClone(shape);

/** 解析 `size` 通道为逐行半径；未指定比例尺时要求非负连续字段并按 `sqrt` 映射到 `[SIZE_MIN_RADIUS, SIZE_MAX_RADIUS]`，全为 0 时回落到 `SIZE_MIN_RADIUS` */
const resolveSizeChannel = (
  ctx: ChannelDefinitionResolveContext,
  binding: IRPlotChannel,
): ChannelResolution<number> | undefined => {
  const { rows, model } = ctx;
  if (channelScale(binding) !== undefined) {
    return resolveNumericChannel(ctx, binding, 'size', { range: SIZE_OUTPUT.range });
  }
  const field = channelField(binding);
  const nonNegative = rows
    .map(row => readFieldPath(row, field))
    .filter((value): value is number => isFiniteNumber(value) && value >= 0);
  const maximum = nonNegative.reduce((max, value) => Math.max(max, value), 0);
  const fieldType =
    model.find(item => item.name === field)?.type ??
    (nonNegative.length > 0 ? FieldMeasurementType.Continuous : undefined);
  const effective =
    fieldType === undefined &&
    rows.some(row => {
      const value = readFieldPath(row, field);
      return typeof value === 'number' ? isFiniteNumber(value) : value != null;
    })
      ? inferFieldType(rows, field)
      : fieldType;
  if (effective !== undefined && effective !== FieldMeasurementType.Continuous) {
    throw new RetikzPlotError('size requires a continuous field');
  }
  const result = resolveNumericChannel(ctx, binding, 'size', {
    type: 'sqrt',
    domain: [0, maximum],
    range: [SIZE_MIN_RADIUS, maximum === 0 ? SIZE_MIN_RADIUS : SIZE_MAX_RADIUS],
    validateInput: raw => raw >= 0,
  });
  if (result === undefined) return undefined;
  if (result.descriptor !== undefined) result.descriptor.fieldType = effective;
  return result;
};

/** 解析 `shape` 通道为逐行形状名称；未指定比例尺时要求分类字段并按定义域顺序循环取用当前形状调色板 */
const resolveShapeChannel = (
  ctx: ChannelDefinitionResolveContext,
  binding: IRPlotChannel,
): ChannelResolution<IRShapeValue> | undefined => {
  const { rows, model, palette: channelPalette } = ctx;
  const field = channelField(binding);
  const scaleName = channelScale(binding);
  const fieldDef = model.find(item => item.name === field);
  if (scaleName !== undefined) {
    const operation = ctx.node.scales.find(item => item.name === scaleName);
    if (operation === undefined) throw new RetikzPlotError(`shape references unknown scale "${scaleName}"`);
    const rawValues = rows.map(row => readFieldPath(row, field));
    const orderedDomain =
      fieldDef?.order === undefined || ('domain' in operation && operation.domain !== undefined)
        ? undefined
        : ctx.resolveCategoryDomain(rawValues, fieldDef.order);
    const mapping = ctx.resolveScaleMapping(
      orderedDomain !== undefined && operation.type === BuiltinDataScale.Ordinal
        ? { ...operation, domain: orderedDomain }
        : operation,
      {
        fieldType: fieldDef?.type,
        values: rawValues.map(value => (typeof value === 'string' || typeof value === 'number' ? value : null)),
      },
    );
    function assertShapeScaleValue(value: number | string | undefined): asserts value is string | undefined {
      if (value === undefined) return;
      if (!isValidShapeName(value)) {
        throw new RetikzPlotError(`shape scale "${scaleName}" must produce supported shape names`);
      }
    }
    for (const value of mapping.range) assertShapeScaleValue(value);
    const diagnostics = ctx.diagnostics;
    return {
      resolver: row => {
        const value = readFieldPath(row, field);
        if (value === undefined || value === null) {
          if (diagnostics !== undefined) {
            reportChannelRowFailure(diagnostics, { channel: 'shape', field, row, raw: value });
          }
          return undefined;
        }
        const mapped = mapping.map(typeof value === 'string' || typeof value === 'number' ? value : null);
        if (!isValidShapeName(mapped)) {
          if (diagnostics !== undefined) {
            reportChannelRowFailure(diagnostics, { channel: 'shape', field, row, raw: value });
          }
          return undefined;
        }
        return mapped;
      },
      descriptor: {
        channel: 'shape',
        scaleType: operation.type,
        scaleName,
        domain: mapping.domain,
        range:
          mapping.thresholds === undefined
            ? mapping.domain.map(value => {
                const mapped = mapping.map(value);
                assertShapeScaleValue(mapped);
                return mapped ?? '';
              })
            : mapping.range,
        field,
        mapping,
      },
    };
  }

  const fieldType = fieldDef?.type;
  if (fieldType !== undefined && fieldType !== FieldMeasurementType.Categorical) {
    throw new RetikzPlotError(
      `plot: shape channel field "${field}" is ${fieldType}; shape requires a categorical field`,
    );
  }

  const values = rows.map(row => readFieldPath(row, field));
  const domain = ctx.resolveCategoryDomain(values, fieldDef?.order);
  const palette = channelPalette?.shape ?? PLOT_SHAPE_PALETTE;
  const shapes = domain.map((_, index) => cloneShapeValue(palette[index % palette.length]));
  const shapeByCategory = new Map(domain.map((category, index) => [category, shapes[index]] as const));

  const diagnostics = ctx.diagnostics;
  return {
    resolver: row => {
      const value = readFieldPath(row, field);
      const resolved = typeof value === 'string' || typeof value === 'number' ? shapeByCategory.get(value) : undefined;
      if (resolved === undefined && diagnostics !== undefined) {
        reportChannelRowFailure(diagnostics, { channel: 'shape', field, row, raw: value });
      }
      return resolved;
    },
    descriptor: { channel: 'shape', scaleType: BuiltinDataScale.Ordinal, domain, range: shapes, field, fieldType },
  };
};

/** 仅面向节点图元的内置视觉通道（`dashed`、`size`、`shape`） */
export const POINT_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<boolean>({
    channel: 'dashed',
    output: { outputKind: 'boolean' },
    resolve: (ctx, binding) =>
      createMarkValueResolver<boolean>(binding, ctx.model, {
        channelName: 'dashed',
        parse: booleanChannelValue,
        diagnostics: ctx.diagnostics,
      }),
    deliver: {
      node: (node, value) => {
        node.style = { ...node.style, dashed: value };
      },
    },
  }),
  defineChannel<number>({
    channel: 'size',
    output: SIZE_OUTPUT,
    legend: LegendForm.Size,
    resolve: (ctx, binding) => resolveSizeChannel(ctx, binding),
    deliver: {
      node: (node, value, context) => {
        if (context.nodeKind === 'pointGlyph') node.layout = { ...node.layout, minimumSize: value * Math.SQRT2 };
      },
    },
  }),
  defineChannel<IRShapeValue>({
    channel: 'shape',
    output: { outputKind: 'symbol', palette: [...PLOT_SHAPE_PALETTE] },
    legend: LegendForm.Symbol,
    resolve: (ctx, binding) => resolveShapeChannel(ctx, binding),
    deliver: {
      node: (node, value, context) => {
        if (context.nodeKind === 'pointGlyph') node.shape = cloneShapeValue(value);
      },
    },
  }),
];
