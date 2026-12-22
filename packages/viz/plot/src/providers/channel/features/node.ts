import type {
  IRContextualColor,
  IRAxisScale,
  IRBoundary,
  IRBoxSize,
  IRBoxSpacing,
  IRFont,
  IRShapeValue,
} from '@retikz/core';
import {
  PathLineCapSchema,
  PathLineJoinSchema,
  PathLineCap,
  PathLineJoin,
  NodeTextAlign,
  ContextualColorSchema,
  AxisScaleSchema,
  BoundarySchema,
  BoxSizeSchema,
  BoxSpacingSchema,
  FontSchema,
  ShapeNameSchema,
} from '@retikz/core';
import { FieldMeasurementType, inferCategoryDomain, inferFieldType, readFieldPath } from '@retikz/data';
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
import { BuiltinPlotScale } from '../../../schemas';
import { PLOT_SHAPE_PALETTE } from '../../theme';
import {
  dashPatternValue,
  shadowValue,
  OPACITY_MIN,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
  blendModeValues,
  createMarkValueResolver,
  booleanChannelValue,
  reportChannelRowFailure,
  resolveNumericChannel,
} from '../_shared';

/** size 通道自动半径映射的默认最大值 */
export const SIZE_MAX_RADIUS = 20;

/** size 通道最小半径（px，user units；对齐散点默认直径 10 量级）；core 换算细节，不外泄 IR */
const SIZE_MIN_RADIUS = 2;

const positiveNumber = (value: unknown): number | undefined => (isFiniteNumber(value) && value > 0 ? value : undefined);

const nonnegativeNumber = (value: unknown): number | undefined =>
  isFiniteNumber(value) && value >= 0 ? value : undefined;

const boxSpacingValue = (value: unknown): number | IRBoxSpacing | undefined => {
  if (isFiniteNumber(value) && value >= 0) return value;
  const result = BoxSpacingSchema.safeParse(value);
  return result.success ? result.data : undefined;
};

const axisScaleValue = (value: unknown): number | IRAxisScale | undefined => {
  if (isFiniteNumber(value) && value > 0) return value;
  const result = AxisScaleSchema.safeParse(value);
  return result.success ? result.data : undefined;
};

const boxSizeValue = (value: unknown): number | IRBoxSize | undefined => {
  if (isFiniteNumber(value) && value >= 0) return value;
  const result = BoxSizeSchema.safeParse(value);
  return result.success ? result.data : undefined;
};

const schemaValue =
  <TValue>(schema: { safeParse: (value: unknown) => { success: boolean; data?: TValue } }) =>
  (value: unknown): TValue | undefined => {
    const result = schema.safeParse(value);
    return result.success ? result.data : undefined;
  };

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
          resolver: row => {
            const value = resolution.resolver(row);
            return value === undefined ? undefined : parse(value);
          },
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
const resolveShapeChannel = (
  ctx: ChannelDefinitionResolveContext,
  mark: IRPlotMark,
): ChannelResolution<JsonValue> | undefined => {
  const { rows, model, palette: channelPalette } = ctx;
  const channel = markChannelEncoding(mark, 'shape');
  if (!channel) return undefined;
  const field = channelField(channel);
  const scaleName = channelScale(channel);
  if (scaleName !== undefined) {
    const operation = ctx.node.scales.find(item => item.name === scaleName);
    if (operation === undefined) throw new RetikzPlotError(`shape references unknown scale "${scaleName}"`);
    const mapping = ctx.resolveScaleMapping(operation, {
      fieldType: model.find(item => item.name === field)?.type,
      values: rows.map(row => {
        const value = readFieldPath(row, field);
        return typeof value === 'string' || typeof value === 'number' ? value : null;
      }),
    });
    function assertShapeScaleValue(value: number | string | undefined): asserts value is string | undefined {
      if (value === undefined) return;
      if (typeof value !== 'string' || !ShapeNameSchema.safeParse(value).success)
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
        if (mapped === undefined || typeof mapped !== 'string' || !ShapeNameSchema.safeParse(mapped).success) {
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

  const fieldType = model.find(definition => definition.name === field)?.type;
  if (fieldType !== undefined && fieldType !== FieldMeasurementType.Categorical) {
    throw new RetikzPlotError(
      `plot: shape channel field "${field}" is ${fieldType}; shape requires a categorical field`,
    );
  }

  const values = rows.map(row => readFieldPath(row, field));
  const domain = inferCategoryDomain(values);
  const palette = channelPalette?.shape ?? PLOT_SHAPE_PALETTE;
  const shapes = domain.map((_, index) => structuredClone(palette[index % palette.length]));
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
    descriptor: { channel: 'shape', scaleType: BuiltinPlotScale.Ordinal, domain, range: shapes, field, fieldType },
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

const textAlignValues: ReadonlySet<string> = new Set(Object.values(NodeTextAlign));

const directNodeChannels = {
  dashOffset: defineSimpleNodeChannel<number>(
    'dashOffset',
    { outputKind: 'number', range: [0, 0] },
    value => (isFiniteNumber(value) ? value : undefined),
    (node, value) => {
      node.style = { ...node.style, dashOffset: value };
    },
  ),
  lineCap: defineSimpleNodeChannel<PathLineCap>(
    'lineCap',
    { outputKind: 'symbol', palette: Object.values(PathLineCap) },
    value => {
      const parsed = PathLineCapSchema.safeParse(value);
      return parsed.success ? parsed.data : undefined;
    },
    (node, value) => {
      node.style = { ...node.style, lineCap: value };
    },
  ),
  lineJoin: defineSimpleNodeChannel<PathLineJoin>(
    'lineJoin',
    { outputKind: 'symbol', palette: Object.values(PathLineJoin) },
    value => {
      const parsed = PathLineJoinSchema.safeParse(value);
      return parsed.success ? parsed.data : undefined;
    },
    (node, value) => {
      node.style = { ...node.style, lineJoin: value };
    },
  ),
  align: defineSimpleNodeChannel<'start' | 'middle' | 'end'>(
    'align',
    { outputKind: 'symbol', palette: [...textAlignValues] },
    value =>
      typeof value === 'string' && textAlignValues.has(value) ? (value as 'start' | 'middle' | 'end') : undefined,
    (node, value) => {
      node.layout = { ...node.layout, textAlign: value };
    },
  ),
  lineHeight: defineSimpleNodeChannel<number>(
    'lineHeight',
    { outputKind: 'number', range: [0, 0] },
    positiveNumber,
    (node, value) => {
      node.layout = { ...node.layout, lineHeight: value };
    },
  ),
  maxTextWidth: defineSimpleNodeChannel<number>(
    'maxTextWidth',
    { outputKind: 'number', range: [0, 0] },
    positiveNumber,
    (node, value) => {
      node.layout = { ...node.layout, maxTextWidth: value };
    },
  ),
  cornerRadius: defineSimpleNodeChannel<number>(
    'cornerRadius',
    { outputKind: 'number', range: [0, 0] },
    nonnegativeNumber,
    (node, value) => {
      node.cornerRadius = value;
    },
  ),
  scale: defineSimpleNodeChannel<JsonValue>(
    'scale',
    { outputKind: 'json' },
    value => axisScaleValue(value),
    (node, value) => {
      node.scale = value as number | IRAxisScale;
    },
  ),
  minimumSize: defineSimpleNodeChannel<JsonValue>(
    'minimumSize',
    { outputKind: 'json' },
    value => boxSizeValue(value),
    (node, value) => {
      node.layout = { ...node.layout, minimumSize: value as number | IRBoxSize };
    },
  ),
  padding: defineSimpleNodeChannel<JsonValue>(
    'padding',
    { outputKind: 'json' },
    value => boxSpacingValue(value),
    (node, value) => {
      node.layout = { ...node.layout, padding: value as number | IRBoxSpacing };
    },
  ),
  margin: defineSimpleNodeChannel<JsonValue>(
    'margin',
    { outputKind: 'json' },
    value => boxSpacingValue(value),
    (node, value) => {
      node.layout = { ...node.layout, margin: value as number | IRBoxSpacing };
    },
  ),
  dashed: defineSimpleNodeChannel<boolean>('dashed', { outputKind: 'boolean' }, booleanChannelValue, (node, value) => {
    node.style = { ...node.style, dashed: value };
  }),
  dotted: defineSimpleNodeChannel<boolean>('dotted', { outputKind: 'boolean' }, booleanChannelValue, (node, value) => {
    node.style = { ...node.style, dotted: value };
  }),
  dashPattern: defineSimpleNodeChannel<Array<number>>(
    'dashPattern',
    { outputKind: 'array' },
    dashPatternValue,
    (node, value) => {
      node.style = { ...node.style, dashPattern: value };
    },
  ),
  font: defineSimpleNodeChannel<JsonValue>(
    'font',
    { outputKind: 'object' },
    value => schemaValue<IRFont>(FontSchema)(value),
    (node, value) => {
      node.style = { ...node.style, font: value as IRFont };
    },
  ),
  boundary: defineSimpleNodeChannel<JsonValue>(
    'boundary',
    { outputKind: 'json' },
    value => schemaValue<IRBoundary>(BoundarySchema)(value),
    (node, value) => {
      node.boundary = value as IRBoundary;
    },
  ),
  shadow: defineSimpleNodeChannel('shadow', { outputKind: 'json' }, shadowValue, (node, value) => {
    node.style = { ...node.style, shadow: value };
  }),
  blendMode: defineSimpleNodeChannel(
    'blendMode',
    { outputKind: 'symbol', palette: [...blendModeValues.values()] },
    value => (typeof value === 'string' ? blendModeValues.get(value) : undefined),
    (node, value) => {
      node.style = { ...node.style, blendMode: value };
    },
  ),
};

const textColorNodeChannel: NodeChannelDefinition<IRContextualColor> = defineNodeChannel<IRContextualColor>({
  channel: 'textColor',
  output: { outputKind: 'color' },
  resolve: (ctx, mark) =>
    createMarkValueResolver<IRContextualColor>(markChannelEncoding(mark, 'textColor'), ctx.model, {
      channelName: 'textColor',
      parse: value => {
        const parsed = ContextualColorSchema.safeParse(value);
        return parsed.success ? parsed.data : undefined;
      },
      diagnostics: ctx.diagnostics,
    }),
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
    if (context.nodeKind === 'pointGlyph') node.shape = value as IRShapeValue;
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
