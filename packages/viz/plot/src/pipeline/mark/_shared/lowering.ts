import type {
  IRChild,
  IRGraphicStyle,
  IRNode,
  IRNodeDefault,
  IRNodeLabel,
  IRPaintValue,
  IRPath,
  IRPathLabel,
  IRScope,
  IRShapeValue,
  IRTextBlock,
} from '@retikz/core';
import {
  DrawableInstanceSchema,
  NodeLayoutSchema,
  NodeStyleSchema,
  PathStyleSchema,
  PathTransformSchema,
} from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { readSourceIndex, readSourceIndices } from '@retikz/data';

import type { AnchorOwner, ChannelValueResolver, MarkChannels, MarkInstance, MarkProvenance } from '../../../contract';
import {
  buildDatumMeta,
  buildMarkLayerMeta,
  expandLabelEntries,
  formatMarkLayerId,
  getMarkChannelEncoding,
  getUnencodedMarkProperty,
} from '../../../contract';
import type { MarkLabelFieldSource } from '../../../providers';
import { resolveLabelText } from '../../../providers';
import type {
  IRPlotIntervalMark,
  IRPlotMark,
  IRPlotMarkNodeLabel,
  IRPlotMarkPathLabel,
  IRPlotPointMark,
} from '../../../schemas';
import type { MarkChannelDeliveries } from '../delivery';
import type { MarkLoweringContext } from '../types';

const PAINT_STYLE_KEYS: ReadonlySet<string> = new Set(['color', 'fill', 'stroke']);

const DRAWABLE_HOST_PROPERTY_KEYS: ReadonlyArray<string> = Object.keys(
  DrawableInstanceSchema.pick({
    animations: true,
    zIndex: true,
    paintOnly: true,
    pointerEvents: true,
  }).shape,
);

const NODE_HOST_PROPERTY_KEYS: ReadonlyArray<string> = [
  'cornerRadius',
  'scale',
  'boundary',
  'rotate',
  ...DRAWABLE_HOST_PROPERTY_KEYS,
];

const PATH_RIBBON_HOST_PROPERTY_KEYS: ReadonlyArray<string> = [
  ...Object.keys(PathTransformSchema.shape),
  ...DRAWABLE_HOST_PROPERTY_KEYS,
];

const PATH_HOST_PROPERTY_KEYS: ReadonlyArray<string> = ['cornerRadius', ...PATH_RIBBON_HOST_PROPERTY_KEYS];

const NODE_STATIC_STYLE_KEYS: ReadonlyArray<string> = Object.keys(NodeStyleSchema.shape).filter(
  key => !PAINT_STYLE_KEYS.has(key),
);

const NODE_STATIC_LAYOUT_KEYS: ReadonlyArray<string> = Object.keys(NodeLayoutSchema.shape);

const PATH_STYLE_KEYS: ReadonlyArray<string> = Object.keys(PathStyleSchema.shape);

const PATH_STATIC_STYLE_KEYS: ReadonlyArray<string> = PATH_STYLE_KEYS.filter(key => !PAINT_STYLE_KEYS.has(key));

/** 折线默认描边宽度（user units） */
export const LINE_STROKE_WIDTH = 2;

/** 无 color 编码时的回退填充 */
export const DEFAULT_FILL = 'currentColor';

const pickDefinedProperties = <T extends Record<string, unknown>>(
  source: Record<string, unknown> | undefined,
  keys: ReadonlyArray<string>,
): T | undefined => {
  if (source === undefined) return undefined;
  let result: Record<string, unknown> | undefined;
  for (const key of keys) {
    const value = source[key];
    if (value === undefined) continue;
    result ??= {};
    result[key] = value;
  }
  return result as T | undefined;
};

/** 将已就位节点按填充颜色分组，并为每组生成共享 `defaults.node` 样式的子 Scope */
export const buildColorGroupedScope = (
  placed: Array<{ color: string | undefined; node: IRNode }>,
  styleFor: (fill: string) => IRNodeDefault,
): IRScope => {
  const groups = new Map<string, Array<IRNode>>();

  for (const { color, node } of placed) {
    const fill = color ?? DEFAULT_FILL;
    const bucket = groups.get(fill);
    if (bucket) bucket.push(node);
    else groups.set(fill, [node]);
  }

  const children: Array<IRChild> = [...groups].map(([fill, nodes]) => ({
    type: 'scope',
    children: nodes,
    defaults: { node: styleFor(fill) },
  }));

  return { type: 'scope', children };
};

/** 组装图元上未被字段编码覆盖、可提升为节点默认样式的描边与透明度常量 */
export const buildConstantNodeStyleOverrides = (mark: IRPlotMark): Partial<IRNodeDefault> => {
  const stroke = getUnencodedMarkProperty<IRPaintValue>(mark, 'stroke');
  const strokeWidth = getUnencodedMarkProperty<number>(mark, 'strokeWidth');
  const opacity = getUnencodedMarkProperty<IRGraphicStyle['opacity']>(mark, 'opacity');

  return {
    style: {
      ...(stroke === undefined ? {} : { stroke }),
      ...(strokeWidth === undefined ? {} : { strokeWidth }),
      ...(opacity === undefined ? {} : { opacity }),
    },
  };
};

/** 装饰数据项节点或路径所需的单行来源上下文 */
export type DatumDecorationInput = Readonly<{
  /** 当前数据行 */
  row: DataRecord;
  /** 当前行在变换结果中的下标 */
  transformedIndex: number;
  /** 图元类型名 */
  markType: string;
  /** 当前数据项所属的系列值 */
  seriesValue?: unknown;
}>;

/** 在来源追踪开启时为数据项节点或路径附加逐数据项 `meta` 与稳定 `id` */
export const decorateDatum = <T extends IRNode | IRPath>(
  node: T,
  datum: DatumDecorationInput,
  markProvenance?: MarkProvenance,
): T => {
  if (!markProvenance) return node;

  const { context, markIndex, registerDatumId } = markProvenance;
  const decorated = { ...node };
  if (context.datumProvenance) {
    decorated.meta = buildDatumMeta(context, {
      markType: datum.markType,
      markIndex,
      transformedIndex: datum.transformedIndex,
      sourceIndex: readSourceIndex(datum.row),
      series: datum.seriesValue,
      sourceIndices: readSourceIndices(datum.row),
    });
  }

  const datumId = registerDatumId?.(datum.row);
  if (datumId !== undefined) decorated.id = datumId;

  return decorated;
};

/** 解析图元标签时的可选行数据、通道解析器与投递上下文 */
export type MarkLabelBuildOptions = Readonly<{
  /** 所属图元（有逐行标签通道投递时提供交付上下文） */
  mark?: IRPlotMark;
  /** 当前数据行；独立实例省略 */
  row?: DataRecord;
  /** 首标签内容通道的逐行解析函数 */
  labelResolver?: ChannelValueResolver<IRTextBlock>;
  /** 标签字段编码配置 */
  encodings?: MarkLabelFieldSource;
  /** 已解析的图元语义通道集合 */
  channels?: MarkChannels;
  /** 已绑定的 Core 宿主标签通道投递集合 */
  deliveries?: MarkChannelDeliveries;
}>;

const omitDisplayFormat = <T extends { text?: unknown; displayFormat?: unknown }>(
  label: T,
): Omit<T, 'displayFormat'> => {
  const { displayFormat: _displayFormat, ...rest } = label;
  void _displayFormat;
  return rest;
};

const resolveLabelEntryText = (
  label: IRPlotMarkNodeLabel | IRPlotMarkPathLabel,
  row: DataRecord | undefined,
  labelResolver: ChannelValueResolver<IRTextBlock> | undefined,
  field?: string,
): IRTextBlock | undefined => {
  if (row === undefined) return label.text;
  if (labelResolver !== undefined) return labelResolver(row);
  return resolveLabelText(label.text, row, { field, displayFormat: label.displayFormat });
};

const collapseResolvedLabels = <T>(labels: Array<T>): T | Array<T> | undefined => {
  if (labels.length === 0) return undefined;
  return labels.length === 1 ? labels[0] : labels;
};

/** 将图元的节点标签配置与字段编码解析为 Core 节点标签 */
export const buildNodeMarkLabels = (
  labels: string | IRPlotMarkNodeLabel | ReadonlyArray<string | IRPlotMarkNodeLabel> | undefined,
  options?: MarkLabelBuildOptions,
): IRNode['label'] | undefined => {
  const encodings = options?.encodings;
  if (labels === undefined && encodings === undefined) return undefined;
  const mark = options?.mark;
  const row = options?.row;
  const labelResolver = options?.labelResolver;
  const channels = options?.channels;
  const deliveries = options?.deliveries;
  const bindings = expandLabelEntries(encodings);
  const hosts = expandLabelEntries(labels);
  const labelCount = Math.max(hosts.length, bindings.length);

  const resolved = Array.from({ length: labelCount }, (_, index) => hosts[index] ?? {}).flatMap(
    (label, index): Array<IRNodeLabel> => {
      const resolver = index === 0 && labelResolver !== undefined ? labelResolver : channels?.labelTexts?.[index];
      const text = resolveLabelEntryText(label, row, resolver, bindings[index]?.text);
      if (text === undefined) return [];
      const output: IRNodeLabel = { ...omitDisplayFormat(label), text };
      if (row !== undefined && mark !== undefined) {
        const labelDeliveries = deliveries?.nodeLabelDeliveries?.[index];
        if (labelDeliveries !== undefined) {
          for (const entry of labelDeliveries) {
            const value = entry.resolver(row);
            if (value !== undefined) entry.deliver(output, value, { mark, row });
          }
        }
      }
      return [output];
    },
  );
  return collapseResolvedLabels(resolved);
};

/** 将图元的路径标签配置与字段编码解析为 Core 路径标签 */
export const buildGeometryMarkLabels = (
  labels: string | IRPlotMarkPathLabel | ReadonlyArray<string | IRPlotMarkPathLabel> | undefined,
  options?: MarkLabelBuildOptions,
): IRPath['label'] | undefined => {
  const encodings = options?.encodings;
  if (labels === undefined && encodings === undefined) return undefined;
  const mark = options?.mark;
  const row = options?.row;
  const labelResolver = options?.labelResolver;
  const channels = options?.channels;
  const deliveries = options?.deliveries;
  const bindings = expandLabelEntries(encodings);
  const hosts = expandLabelEntries(labels);
  const labelCount = Math.max(hosts.length, bindings.length);

  const resolved = Array.from({ length: labelCount }, (_, index) => hosts[index] ?? {}).flatMap(
    (label, index): Array<IRPathLabel> => {
      const resolver = index === 0 && labelResolver !== undefined ? labelResolver : channels?.labelTexts?.[index];
      const text = resolveLabelEntryText(label, row, resolver, bindings[index]?.text);
      if (text === undefined) return [];
      const output: IRPathLabel = { ...omitDisplayFormat(label), text };
      if (row !== undefined && mark !== undefined) {
        const labelDeliveries = deliveries?.pathLabelDeliveries?.[index];
        if (labelDeliveries !== undefined) {
          for (const entry of labelDeliveries) {
            const value = entry.resolver(row);
            if (value !== undefined) entry.deliver(output, value, { mark, row });
          }
        }
      }

      return [output];
    },
  );
  return collapseResolvedLabels(resolved);
};

/** 位置图元附属标签挂载参数 */
export type DatumLabelAttachOptions = Readonly<{
  /** 当前数据行 */
  row: DataRecord;
  /** 主标签文本求值器 */
  labelResolver?: ChannelValueResolver<IRTextBlock>;
  /** 当前图元语义通道集合 */
  channels?: MarkChannels;
  /** 当前图元已绑定宿主通道投递集合 */
  deliveries?: MarkChannelDeliveries;
}>;

/** 当位置图元配置了标签且当前行解析出内容时，将 Core 节点标签挂载到数据项节点 */
export const attachDatumLabel = (
  node: IRNode,
  mark: IRPlotPointMark | IRPlotIntervalMark,
  { row, labelResolver, channels, deliveries }: DatumLabelAttachOptions,
): IRNode => {
  if (mark.properties?.label === undefined && mark.encodings?.label === undefined) return node;

  const label = buildNodeMarkLabels(mark.properties?.label, {
    mark,
    row,
    labelResolver,
    encodings: mark.encodings?.label,
    channels,
    deliveries,
  });

  return label === undefined ? node : { ...node, label };
};

/** 按 Core 路径宿主属性键集合提取变换、实例参与与可选圆角属性 */
export const pickPathHostProperties = (
  properties: Record<string, unknown> | undefined,
  includeCornerRadius = true,
): Partial<IRPath> =>
  pickDefinedProperties<Partial<IRPath>>(
    properties,
    includeCornerRadius ? PATH_HOST_PROPERTY_KEYS : PATH_RIBBON_HOST_PROPERTY_KEYS,
  ) ?? {};

/** 按 Core `PathStyleSchema` 键集合从图元属性中提取路径样式，避免 Plot 专属字段泄漏至 `IRPath.style` */
export const pickPathStyleProperties = (
  properties: Record<string, unknown> | undefined,
): NonNullable<IRPath['style']> =>
  pickDefinedProperties<NonNullable<IRPath['style']>>(properties, PATH_STYLE_KEYS) ?? {};

/** 预解析图元静态 Node 属性；返回前后置应用器以避免逐行重复查询与对象形状双重克隆 */
export type StaticNodeApplier = Readonly<{
  /** 在逐行通道投递前写入静态标量与样式基线 */
  applyBase: (node: IRNode) => void;
  /** 若对象型静态 shape 需作为编码缺值回退，则在投递后仅于 `node.shape === undefined` 时克隆写入 */
  applyDeferredShape?: (node: IRNode) => void;
}>;

/** 按图元一次性预解析静态 Node 属性，无静态属性时返回 `undefined` */
export const createStaticNodeApplier = (mark: IRPlotMark): StaticNodeApplier | undefined => {
  const properties = mark.properties as Record<string, unknown> | undefined;
  if (properties === undefined) return undefined;

  const shape = properties.shape as IRShapeValue | undefined;
  const deferObjectShape =
    shape !== undefined && typeof shape !== 'string' && getMarkChannelEncoding(mark, 'shape') !== undefined;

  const staticHost = pickDefinedProperties<Partial<IRNode>>(properties, NODE_HOST_PROPERTY_KEYS);
  const staticStyle = pickDefinedProperties<NonNullable<IRNode['style']>>(properties, NODE_STATIC_STYLE_KEYS);
  const baseLayout = pickDefinedProperties<NonNullable<IRNode['layout']>>(properties, NODE_STATIC_LAYOUT_KEYS);
  const authoredSize = properties.size as number | undefined;
  const staticLayout =
    authoredSize !== undefined ? { ...baseLayout, minimumSize: authoredSize * Math.SQRT2 } : baseLayout;

  const hasBase =
    staticHost !== undefined ||
    (shape !== undefined && !deferObjectShape) ||
    staticStyle !== undefined ||
    staticLayout !== undefined;

  if (!hasBase && !deferObjectShape) return undefined;

  return {
    applyBase: node => {
      if (staticHost !== undefined) Object.assign(node, staticHost);
      if (shape !== undefined && !deferObjectShape) {
        node.shape = typeof shape === 'string' ? shape : structuredClone(shape);
      }
      if (staticStyle !== undefined) node.style = { ...node.style, ...staticStyle };
      if (staticLayout !== undefined) node.layout = { ...node.layout, ...staticLayout };
    },
    ...(deferObjectShape
      ? {
          applyDeferredShape: (node: IRNode) => {
            if (node.shape === undefined) node.shape = structuredClone(shape);
          },
        }
      : {}),
  };
};

/** 将作者声明的静态 Node 外观、排版与几何属性作为基线原地写入单个 Core 节点 */
export const applyStaticNodeProperties = (node: IRNode, mark: IRPlotMark): void => {
  const applier = createStaticNodeApplier(mark);
  if (applier === undefined) return;
  applier.applyBase(node);
  applier.applyDeferredShape?.(node);
};

/** 按图元一次性预解析静态 Path 属性，无静态属性时返回 `undefined` */
export const createStaticPathApplier = (mark: IRPlotMark): ((path: IRPath) => void) | undefined => {
  const properties = mark.properties as Record<string, unknown> | undefined;
  if (properties === undefined) return undefined;

  const staticHost = pickDefinedProperties<Partial<IRPath>>(properties, PATH_HOST_PROPERTY_KEYS);
  const staticStyle = pickDefinedProperties<NonNullable<IRPath['style']>>(properties, PATH_STATIC_STYLE_KEYS);

  if (staticHost === undefined && staticStyle === undefined) return undefined;

  return path => {
    if (staticHost !== undefined) Object.assign(path, staticHost);
    if (staticStyle !== undefined) path.style = { ...path.style, ...staticStyle };
  };
};

/** 将已解析的逐行 Node 通道值原地写入单个 Core 节点 */
export const applyNodeChannelDeliveries = (
  node: IRNode,
  mark: IRPlotMark,
  row: DataRecord,
  deliveries?: MarkChannelDeliveries,
  staticApplier?: StaticNodeApplier,
): void => {
  const applier = staticApplier ?? createStaticNodeApplier(mark);
  applier?.applyBase(node);
  for (const entry of deliveries?.nodeDeliveries ?? []) {
    const value = entry.resolver(row);
    if (value !== undefined) entry.deliver(node, value, { mark, row });
  }
  applier?.applyDeferredShape?.(node);
};

/** 将已解析的逐行 Path 通道值原地写入单个 Core 路径（不含静态基线写入） */
export const applyPathChannelDeliveries = (
  path: IRPath,
  mark: IRPlotMark,
  row: DataRecord | undefined,
  deliveries?: MarkChannelDeliveries,
): void => {
  if (row === undefined) return;
  for (const entry of deliveries?.pathDeliveries ?? []) {
    const value = entry.resolver(row);
    if (value !== undefined) entry.deliver(path, value, { mark, row });
  }
};

/** 为图元外层 Scope 挂载显式图元标识，并在开启来源追踪时补充合成 `id` 与图层来源 `meta` */
export const attachMarkLayer = (
  layer: IRScope,
  mark: Pick<IRPlotMark, 'id' | 'type'>,
  layerContext: MarkProvenance | MarkLoweringContext | undefined,
): IRScope => {
  const markContext = layerContext !== undefined && 'context' in layerContext ? undefined : layerContext;
  const markProvenance =
    layerContext !== undefined && 'context' in layerContext ? layerContext : layerContext?.provenance;
  const explicitId =
    mark.id !== undefined && layerContext !== undefined
      ? formatMarkLayerId(markContext?.plotId ?? markProvenance?.context.plotId, mark.id, layerContext.markIndex)
      : undefined;
  if (!markProvenance) return explicitId === undefined ? layer : { ...layer, id: explicitId };

  const { context, markIndex } = markProvenance;
  const id = formatMarkLayerId(context.plotId, mark.id, markIndex);

  return {
    ...layer,
    ...(id !== undefined ? { id } : {}),
    meta: buildMarkLayerMeta(mark.type, markIndex),
  };
};

/** 格式化坐标系不支持指定图元时的统一 fail-loud 错误文案 */
export const formatUnsupportedMarkMessage = (markType: string, frameType: string): string =>
  `plot: ${markType} mark is not supported under the ${frameType} coordinate system (this coordinate system does not provide the geometry for ${markType} marks this round)`;

/** 按真实实例身份为节点或完整路径登记并挂载稳定锚点 `id`；未配置锚点规则时原样返回 */
export const attachMarkAnchor = <T extends IRNode | IRPath>(
  node: T,
  mark: IRPlotMark,
  instance: MarkInstance,
  ctx: MarkLoweringContext | undefined,
  role?: string,
): T => {
  if (mark.anchorId === undefined || ctx?.anchors === undefined) return node;
  const owner: AnchorOwner = {
    markType: mark.type,
    markId: mark.id,
    markIndex: ctx.markIndex,
    role,
    ...(instance.kind === 'single' ? { kind: 'single' } : { kind: 'row', transformedIndex: instance.transformedIndex }),
  };
  const identity = ctx.anchors.identify(mark.anchorId, instance, owner);
  ctx.anchors.register(identity.id, owner);
  if (node.type === 'node') ctx.targets?.register(identity, owner, 'node');
  return { ...node, id: identity.id };
};
