import type { IRContextualColor, IRShapeValue } from '@retikz/core';
import { ContextualColorSchema } from '@retikz/core';
import { BuiltinDataScale, FieldMeasurementType, inferFieldType, readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type {
  ChannelDefinitionResolveContext,
  AnyChannelDefinition,
  ChannelResolution,
  NodeChannelDefinition,
} from '../../../contract';
import { channelField, channelScale, markChannelEncoding, defineNodeChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotMark } from '../../../schemas';
import { PLOT_SHAPE_PALETTE } from '../../theme';
import {
  dashPatternValue,
  OPACITY_MIN,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
  createMarkValueResolver,
  booleanChannelValue,
  reportChannelRowFailure,
  resolveNumericChannel,
} from '../_shared';
import { createColorChannelDefinition } from './paint';

/** size 通道自动半径映射的默认最大值 */
export const SIZE_MAX_RADIUS = 20;

/** size 通道最小半径（px，user units；对齐散点默认直径 10 量级）；core 换算细节，不外泄 IR */
const SIZE_MIN_RADIUS = 2;

const isValidShapeName = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const defineSimpleNodeChannel = <TValue extends JsonValue>(
  channel: string,
  output: NodeChannelDefinition<TValue>['output'],
  parse: (value: unknown) => TValue | undefined,
  deliver: NodeChannelDefinition<TValue>['deliver'],
): NodeChannelDefinition<TValue> =>
  defineNodeChannel<TValue>({
    channel,
    output,
    resolve: (ctx, mark) => {
      const encoding = markChannelEncoding(mark, channel);
      if (encoding !== undefined && channelScale(encoding) !== undefined && output.outputKind === 'number') {
        const resolution = resolveNumericChannel(ctx, encoding, channel, {
          validateValue: value => parse(value) !== undefined,
        });
        if (resolution === undefined) return undefined;
        return {
          ...resolution,
          resolver: row => resolution.resolver(row) as TValue | undefined,
        };
      }
      return createMarkValueResolver<TValue>(encoding, ctx.model, {
        channelName: channel,
        parse,
        diagnostics: ctx.diagnostics,
      });
    },
    deliver,
  });

/** 解析 `size` 通道为逐行半径；未指定比例尺时要求非负连续字段并按 `sqrt` 映射到 `[SIZE_MIN_RADIUS, SIZE_MAX_RADIUS]`，全为 0 时回落到 `SIZE_MIN_RADIUS` */
export const resolveSizeChannel = (
  ctx: ChannelDefinitionResolveContext,
  mark: IRPlotMark,
): ChannelResolution<number> | undefined => {
  const { rows, model } = ctx;
  const channel = markChannelEncoding(mark, 'size');
  if (channel === undefined) return undefined;
  if (channelScale(channel) !== undefined)
    return resolveNumericChannel(ctx, channel, 'size', { range: [SIZE_MIN_RADIUS, SIZE_MAX_RADIUS] });
  const field = channelField(channel);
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
  if (effective !== undefined && effective !== FieldMeasurementType.Continuous)
    throw new RetikzPlotError('size requires a continuous field');
  const result = resolveNumericChannel(ctx, channel, 'size', {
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
const cloneShapeValue = (shape: IRShapeValue): IRShapeValue =>
  typeof shape === 'string' ? shape : structuredClone(shape);

const resolveShapeChannel = (
  ctx: ChannelDefinitionResolveContext,
  mark: IRPlotMark,
): ChannelResolution<JsonValue> | undefined => {
  const { rows, model, palette: channelPalette } = ctx;
  const channel = markChannelEncoding(mark, 'shape');
  if (!channel) return undefined;
  const field = channelField(channel);
  const scaleName = channelScale(channel);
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
      if (!isValidShapeName(value))
        throw new RetikzPlotError(`shape scale "${scaleName}" must produce supported shape names`);
    }
    for (const value of mapping.range) assertShapeScaleValue(value);
    const diagnostics = ctx.diagnostics;
    return {
      resolver: row => {
        const value = readFieldPath(row, field);
        if (value === undefined || value === null) {
          if (diagnostics !== undefined)
            reportChannelRowFailure(diagnostics, { channel: 'shape', field, row, raw: value });
          return undefined;
        }
        const mapped = mapping.map(typeof value === 'string' || typeof value === 'number' ? value : null);
        if (!isValidShapeName(mapped)) {
          if (diagnostics !== undefined)
            reportChannelRowFailure(diagnostics, { channel: 'shape', field, row, raw: value });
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
    // shape legend：每类别一形状 swatch，domain = 类别序、range = 对应形状名
    descriptor: { channel: 'shape', scaleType: BuiltinDataScale.Ordinal, domain, range: shapes, field, fieldType },
  };
};

const numericNodeChannels: {
  opacity: NodeChannelDefinition<number>;
  fillOpacity: NodeChannelDefinition<number>;
  strokeOpacity: NodeChannelDefinition<number>;
  rotate: NodeChannelDefinition<number>;
  zIndex: NodeChannelDefinition<number>;
  strokeWidth: NodeChannelDefinition<number>;
} = {
  opacity: defineNodeChannel<number>({
    channel: 'opacity',
    output: { outputKind: 'number', range: [OPACITY_MIN, 1], clamp: true },
    legend: 'ramp',
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, markChannelEncoding(mark, 'opacity'), 'opacity', {
        range: [OPACITY_MIN, 1],
        clamp: true,
      }),
    deliver: (node, value) => {
      node.style = {
        ...node.style,
        opacity: {
          ...(typeof node.style?.opacity === 'number' ? { overall: node.style.opacity } : node.style?.opacity),
          overall: value,
        },
      };
    },
  }),
  fillOpacity: defineNodeChannel<number>({
    channel: 'fillOpacity',
    output: { outputKind: 'number', range: [0.2, 1], clamp: true },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, markChannelEncoding(mark, 'fillOpacity'), 'fillOpacity', {
        range: [0.2, 1],
        clamp: true,
      }),
    deliver: (node, value) => {
      node.style = {
        ...node.style,
        opacity: {
          ...(typeof node.style?.opacity === 'number' ? { overall: node.style.opacity } : node.style?.opacity),
          fill: value,
        },
      };
    },
  }),
  strokeOpacity: defineNodeChannel<number>({
    channel: 'strokeOpacity',
    output: { outputKind: 'number', range: [0.2, 1], clamp: true },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, markChannelEncoding(mark, 'strokeOpacity'), 'strokeOpacity', {
        range: [0.2, 1],
        clamp: true,
      }),
    deliver: (node, value) => {
      node.style = {
        ...node.style,
        opacity: {
          ...(typeof node.style?.opacity === 'number' ? { overall: node.style.opacity } : node.style?.opacity),
          stroke: value,
        },
      };
    },
  }),
  rotate: defineNodeChannel<number>({
    channel: 'rotate',
    output: { outputKind: 'number', range: [0, 0] },
    resolve: (ctx, mark) => resolveNumericChannel(ctx, markChannelEncoding(mark, 'rotate'), 'rotate'),
    deliver: (node, value) => {
      node.rotate = value;
    },
  }),
  zIndex: defineNodeChannel<number>({
    channel: 'zIndex',
    output: { outputKind: 'number', range: [0, 0] },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, markChannelEncoding(mark, 'zIndex'), 'zIndex', {
        integer: true,
      }),
    deliver: (node, value) => {
      node.zIndex = value;
    },
  }),
  strokeWidth: defineNodeChannel<number>({
    channel: 'strokeWidth',
    output: { outputKind: 'number', range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX], clamp: true },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, markChannelEncoding(mark, 'strokeWidth'), 'strokeWidth', {
        range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX],
        clamp: true,
      }),
    deliver: (node, value, context) => {
      if (context.nodeKind === 'pointGlyph' || context.nodeKind === 'cell')
        node.style = { ...node.style, strokeWidth: value };
    },
  }),
};

const directNodeChannels = {
  dashed: defineSimpleNodeChannel<boolean>('dashed', { outputKind: 'boolean' }, booleanChannelValue, (node, value) => {
    node.style = { ...node.style, dashed: value };
  }),
  dashPattern: defineSimpleNodeChannel<Array<number>>(
    'dashPattern',
    { outputKind: 'array' },
    dashPatternValue,
    (node, value) => {
      node.style = { ...node.style, dashPattern: value };
    },
  ),
};

const textColorNodeChannel: NodeChannelDefinition<IRContextualColor> = defineNodeChannel<IRContextualColor>({
  channel: 'textColor',
  output: { outputKind: 'color' },
  resolve: (ctx, mark) => {
    const binding = markChannelEncoding(mark, 'textColor');
    if (binding === undefined) return undefined;
    if (channelScale(binding) === undefined) {
      return createMarkValueResolver<IRContextualColor>(binding, ctx.model, {
        channelName: 'textColor',
        parse: value => {
          const parsed = ContextualColorSchema.safeParse(value);
          return parsed.success ? parsed.data : undefined;
        },
        diagnostics: ctx.diagnostics,
      });
    }
    const resolution = createColorChannelDefinition({ channel: 'textColor', pick: () => binding }).resolve(ctx, mark);
    if (resolution === undefined) return undefined;
    return {
      resolver: row => {
        const value = resolution.resolver(row);
        if (value === undefined) return undefined;
        const parsed = ContextualColorSchema.safeParse(value);
        return parsed.success ? parsed.data : undefined;
      },
      ...(resolution.descriptor !== undefined ? { descriptor: resolution.descriptor } : {}),
    };
  },
  deliver: (node, value, context) => {
    if (context.nodeKind === 'pointText') node.style = { ...node.style, textColor: value };
  },
});

const sizeNodeChannel: NodeChannelDefinition<number> = defineNodeChannel<number>({
  channel: 'size',
  output: { outputKind: 'number', range: [SIZE_MIN_RADIUS, SIZE_MAX_RADIUS] },
  legend: 'size',
  resolve: resolveSizeChannel,
  deliver: (node, value, context) => {
    if (context.nodeKind === 'pointGlyph') node.layout = { ...node.layout, minimumSize: value * Math.SQRT2 };
  },
});

const shapeNodeChannel: NodeChannelDefinition<JsonValue> = defineNodeChannel<JsonValue>({
  channel: 'shape',
  output: { outputKind: 'symbol', palette: [...PLOT_SHAPE_PALETTE] },
  legend: 'symbol',
  resolve: resolveShapeChannel,
  deliver: (node, value, context) => {
    if (context.nodeKind === 'pointGlyph') node.shape = cloneShapeValue(value as IRShapeValue);
  },
});

/** 内置 Node 通道 definition 的按名称索引类型 */
type BuiltinNodeChannels = {
  /** 映射 Node 整体透明度 */
  opacity: NodeChannelDefinition<number>;
  /** 映射 Node 填充透明度 */
  fillOpacity: NodeChannelDefinition<number>;
  /** 映射 Node 描边透明度 */
  strokeOpacity: NodeChannelDefinition<number>;
  /** 映射 Node 旋转角度 */
  rotate: NodeChannelDefinition<number>;
  /** 映射 Node 的绘制排序层级 */
  zIndex: NodeChannelDefinition<number>;
  /** 映射 Node 文字颜色 */
  textColor: NodeChannelDefinition<IRContextualColor>;
  /** 映射点图元尺寸 */
  size: NodeChannelDefinition<number>;
  /** 映射点图元形状 */
  shape: NodeChannelDefinition<JsonValue>;
  /** 映射 Node 描边宽度 */
  strokeWidth: NodeChannelDefinition<number>;
} & typeof directNodeChannels;

/** 内置 Node 通道定义，lowering 前与自定义通道合并至同一注册表 */
export const BUILTIN_NODE_CHANNELS: BuiltinNodeChannels = {
  ...numericNodeChannels,
  ...directNodeChannels,
  textColor: textColorNodeChannel,
  size: sizeNodeChannel,
  shape: shapeNodeChannel,
};

/** 内置 Node 通道 definition 集合 */
export const NODE_CHANNELS: ReadonlyArray<AnyChannelDefinition> = Object.values(BUILTIN_NODE_CHANNELS);
