import type {
  IRChild,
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
import type { DataRecord } from '@retikz/data';
import { readSourceIndex, readSourceIndices } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type { CellGeometry, ChannelValueEvaluator, MarkChannels, MarkInstance } from '../../../contract';
import { expandLabelEntries, getMarkChannelEncoding, getUnencodedMarkProperty } from '../../../contract';
import type { MarkLabelFieldSource } from '../../../resolve';
import { resolveLabelText } from '../../../resolve';
import type {
  IRPlotIntervalMark,
  IRPlotMark,
  IRPlotMarkNodeLabel,
  IRPlotMarkPathLabel,
  IRPlotPointMark,
} from '../../../schemas';
import {
  NODE_HOST_PROPERTY_KEYS,
  NODE_STATIC_LAYOUT_KEYS,
  NODE_STATIC_STYLE_KEYS,
  PATH_HOST_PROPERTY_KEYS,
  PATH_RIBBON_HOST_PROPERTY_KEYS,
  PATH_STATIC_STYLE_KEYS,
  PATH_STYLE_KEYS,
} from '../../../schemas';
import type { MarkProvenance } from '../../provenance';
import { buildDatumMeta, buildMarkLayerMeta, formatMarkLayerId } from '../../provenance';
import type { AnchorOwner } from '../anchors';
import type { CoreMarkLoweringContext, RenderedDatumFact } from '../types';
import type { ChannelDeliveryEntry, MarkChannelDeliveries } from './delivery';

/** 折线默认描边宽度（user units） */
export const LINE_STROKE_WIDTH = 2;

/** 无 color 编码时的回退填充 */
export const DEFAULT_FILL = 'currentColor';

/** 零平移偏移常量 */
export const ZERO_OFFSET: Vector2 = [0, 0];

/** 将纯领域 `CellGeometry` 装配为 Core `IRNode` 几何骨架（克隆 `position` 与 `minimumSize` 副本防止 writer 原地修改污染编译期几何） */
export const buildCellGeometryNode = (
  geometry: CellGeometry,
  options?: Readonly<{ omitStringShape?: boolean }>,
): IRNode => {
  const node: IRNode = {
    type: 'node',
    position: [geometry.position[0], geometry.position[1]],
  };
  if (geometry.shape !== undefined && !(options?.omitStringShape === true && typeof geometry.shape === 'string')) {
    node.shape = geometry.shape;
  }
  if (geometry.minimumSize !== undefined) {
    node.layout = {
      minimumSize: typeof geometry.minimumSize === 'number' ? geometry.minimumSize : { ...geometry.minimumSize },
    };
  }
  if (geometry.cornerRadius !== undefined) {
    node.cornerRadius = geometry.cornerRadius;
  }
  return node;
};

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

/** 合并外层容器、图元图层与坐标作用域上下文元数据，供正向定位事实收集复用 */
export const buildMarkInheritedMeta = (
  mark: Pick<IRPlotMark, 'type'>,
  ctx: CoreMarkLoweringContext | undefined,
): JsonObject => ({
  ...(ctx?.containerMeta ?? {}),
  ...(ctx?.provenance !== undefined ? buildMarkLayerMeta(mark.type, ctx.provenance.markIndex) : {}),
  ...(ctx?.scopeContext ?? {}),
});

/** 合并图元图层继承元数据、单个实体的自身元数据与坐标作用域上下文 */
export const mergeDatumEffectiveMeta = (
  markLayerMeta: JsonObject,
  ownMeta: JsonObject | undefined,
  scopeContext: JsonObject | undefined,
): JsonObject => ({
  ...markLayerMeta,
  ...(ownMeta ?? {}),
  ...(scopeContext ?? {}),
});

/** 构造已下沉单条数据项的正向定位事实；未启用定位收集或数据项溯源时返回 `undefined` */
export const buildRenderedDatumFact = (
  basePosition: Position,
  entity: Pick<IRNode | IRPath, 'meta' | 'id'>,
  transformedIndex: number | undefined,
  markIndex: number,
  markLayerMeta: JsonObject | undefined,
  ctx: CoreMarkLoweringContext | undefined,
): RenderedDatumFact | undefined => {
  if (
    ctx?.locationCollector === undefined ||
    markLayerMeta === undefined ||
    transformedIndex === undefined ||
    ctx.provenance?.context.datumProvenance !== true
  ) {
    return undefined;
  }
  const offset = ctx.offset ?? ZERO_OFFSET;
  return {
    position: [basePosition[0] + offset[0], basePosition[1] + offset[1]],
    meta: mergeDatumEffectiveMeta(markLayerMeta, entity.meta, ctx.scopeContext),
    ...(entity.id === undefined ? {} : { id: entity.id }),
    transformedIndex,
    markIndex,
  };
};

/** 按逐行 fill / stroke 通道（及编码缺值回退常量）更新节点样式 */
export const applyRowFillStroke = (
  node: IRNode,
  row: DataRecord | undefined,
  {
    fillOf,
    authoredFill,
    strokeOf,
    authoredStroke,
  }: Readonly<{
    fillOf?: ChannelValueEvaluator<IRPaintValue>;
    authoredFill?: IRPaintValue;
    strokeOf?: ChannelValueEvaluator<IRPaintValue>;
    authoredStroke?: IRPaintValue;
  }>,
): void => {
  if (row === undefined) return;
  const fill = fillOf?.(row) ?? (fillOf !== undefined ? authoredFill : undefined);
  if (fill !== undefined) node.style = { ...node.style, fill };
  const stroke = strokeOf?.(row) ?? (strokeOf !== undefined ? authoredStroke : undefined);
  if (stroke !== undefined) node.style = { ...node.style, stroke };
};

/** 统一为独立实例或数据行节点完成来源装饰、锚点挂载与附属标签装配 */
export const finalizeDatumNode = (
  base: IRNode,
  mark: IRPlotPointMark | IRPlotIntervalMark,
  instance: MarkInstance,
  ctx: CoreMarkLoweringContext | undefined,
  {
    channels,
    deliveries,
    seriesValue,
  }: Readonly<{
    channels: MarkChannels;
    deliveries?: MarkChannelDeliveries;
    seriesValue?: unknown;
  }>,
): IRNode => {
  if (instance.kind !== 'row') {
    const fixedLabels = buildNodeMarkLabels(mark.properties?.label);
    return attachMarkAnchor(
      { ...base, ...(fixedLabels === undefined ? {} : { label: fixedLabels }) },
      mark,
      instance,
      ctx,
    );
  }
  const decorated = decorateDatum(
    base,
    {
      row: instance.row,
      transformedIndex: instance.transformedIndex,
      markType: mark.type,
      ...(seriesValue === undefined ? {} : { seriesValue }),
    },
    ctx?.provenance,
  );
  return attachDatumLabel(attachMarkAnchor(decorated, mark, instance, ctx), mark, {
    row: instance.row,
    channels,
    deliveries,
  });
};

/** 将已就位节点组装为按颜色分组或单层默认样式的图层 Scope，并按最终发射顺序逐项触发回调 */
export const buildNodeMarkScope = <T extends { color: string | undefined; node: IRNode }>(
  placed: ReadonlyArray<T>,
  {
    colorOf,
    styleFor,
    defaultColor = DEFAULT_FILL,
    onEmit,
  }: Readonly<{
    colorOf: ChannelValueEvaluator<string> | undefined;
    styleFor: (color: IRPaintValue) => IRNodeDefault;
    defaultColor?: IRPaintValue;
    onEmit?: (item: T) => void;
  }>,
): IRScope => {
  if (!colorOf) {
    const children: Array<IRNode> = [];
    for (const item of placed) {
      onEmit?.(item);
      children.push(item.node);
    }
    return {
      type: 'scope',
      children,
      defaults: { node: styleFor(defaultColor) },
    };
  }

  const groups = new Map<string, Array<T>>();
  for (const item of placed) {
    const fill = item.color ?? DEFAULT_FILL;
    const bucket = groups.get(fill);
    if (bucket) bucket.push(item);
    else groups.set(fill, [item]);
  }

  const children: Array<IRChild> = [...groups].map(([fill, items]) => {
    const nodes: Array<IRNode> = [];
    for (const item of items) {
      onEmit?.(item);
      nodes.push(item.node);
    }
    return {
      type: 'scope',
      children: nodes,
      defaults: { node: styleFor(fill) },
    };
  });

  return { type: 'scope', children };
};

/** 组装图元上未被字段编码覆盖、可提升为节点默认样式的描边与透明度常量 */
export const buildConstantNodeStyleOverrides = (mark: IRPlotMark): Partial<IRNodeDefault> => {
  const stroke = getUnencodedMarkProperty(mark, 'stroke');
  const strokeWidth = getUnencodedMarkProperty(mark, 'strokeWidth');
  const opacity = getUnencodedMarkProperty(mark, 'opacity');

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
  const datumId = registerDatumId?.(datum.row);
  if (!context.datumProvenance && datumId === undefined) return node;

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

  if (datumId !== undefined) decorated.id = datumId;

  return decorated;
};

/** 解析图元标签时的可选行数据、通道解析器与投递上下文 */
export type MarkLabelBuildOptions = Readonly<{
  /** 所属图元（有逐行标签通道投递时提供交付上下文） */
  mark?: IRPlotMark;
  /** 当前数据行；独立实例省略 */
  row?: DataRecord;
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

const evaluateLabelEntryText = (
  label: IRPlotMarkNodeLabel | IRPlotMarkPathLabel,
  row: DataRecord | undefined,
  labelResolver: ChannelValueEvaluator<IRTextBlock> | undefined,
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

const buildMarkLabels = <
  TSource extends IRPlotMarkNodeLabel | IRPlotMarkPathLabel,
  TOutput extends IRNodeLabel | IRPathLabel,
>(
  labels: string | TSource | ReadonlyArray<string | TSource> | undefined,
  labelDeliveriesByIndex: Readonly<Record<number, ReadonlyArray<ChannelDeliveryEntry<TOutput>>>> | undefined,
  construct: (label: TSource, text: IRTextBlock) => TOutput,
  options?: MarkLabelBuildOptions,
): TOutput | Array<TOutput> | undefined => {
  const encodings = options?.encodings;
  if (labels === undefined && encodings === undefined) return undefined;
  const mark = options?.mark;
  const row = options?.row;
  const channels = options?.channels;
  const bindings = expandLabelEntries(encodings);
  const hosts = expandLabelEntries(labels);
  const labelCount = Math.max(hosts.length, bindings.length);

  const resolved: Array<TOutput> = [];
  for (let index = 0; index < labelCount; index += 1) {
    const label = (hosts[index] ?? {}) as TSource;
    const text = evaluateLabelEntryText(label, row, channels?.labelTexts?.[index], bindings[index]?.text);
    if (text === undefined) continue;
    const output = construct(label, text);
    if (row !== undefined && mark !== undefined) {
      const labelDeliveries = labelDeliveriesByIndex?.[index];
      if (labelDeliveries !== undefined) {
        for (const entry of labelDeliveries) {
          const value = entry.evaluate(row);
          if (value !== undefined) entry.deliver(output, value, { mark, row });
        }
      }
    }
    resolved.push(output);
  }
  return collapseResolvedLabels(resolved);
};

/** 将图元的节点标签配置与字段编码解析为 Core 节点标签 */
export const buildNodeMarkLabels = (
  labels: string | IRPlotMarkNodeLabel | ReadonlyArray<string | IRPlotMarkNodeLabel> | undefined,
  options?: MarkLabelBuildOptions,
): IRNode['label'] | undefined =>
  buildMarkLabels<IRPlotMarkNodeLabel, IRNodeLabel>(
    labels,
    options?.deliveries?.nodeLabelDeliveries,
    (label, text) => ({ ...omitDisplayFormat(label), text }),
    options,
  );

/** 将图元的路径标签配置与字段编码解析为 Core 路径标签 */
export const buildGeometryMarkLabels = (
  labels: string | IRPlotMarkPathLabel | ReadonlyArray<string | IRPlotMarkPathLabel> | undefined,
  options?: MarkLabelBuildOptions,
): IRPath['label'] | undefined =>
  buildMarkLabels<IRPlotMarkPathLabel, IRPathLabel>(
    labels,
    options?.deliveries?.pathLabelDeliveries,
    (label, text) => ({ ...omitDisplayFormat(label), text }),
    options,
  );

/** 位置图元附属标签挂载参数 */
export type DatumLabelAttachOptions = Readonly<{
  /** 当前数据行 */
  row: DataRecord;
  /** 当前图元语义通道集合 */
  channels?: MarkChannels;
  /** 当前图元已绑定宿主通道投递集合 */
  deliveries?: MarkChannelDeliveries;
}>;

/** 当位置图元配置了标签且当前行解析出内容时，将 Core 节点标签挂载到数据项节点 */
export const attachDatumLabel = (
  node: IRNode,
  mark: IRPlotPointMark | IRPlotIntervalMark,
  { row, channels, deliveries }: DatumLabelAttachOptions,
): IRNode => {
  if (mark.properties?.label === undefined && mark.encodings?.label === undefined) return node;

  const label = buildNodeMarkLabels(mark.properties?.label, {
    mark,
    row,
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
    const value = entry.evaluate(row);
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
    const value = entry.evaluate(row);
    if (value !== undefined) entry.deliver(path, value, { mark, row });
  }
};

/** 为图元外层 Scope 挂载显式图元标识，并在开启来源追踪时补充合成 `id` 与图层来源 `meta` */
export const attachMarkLayer = (
  layer: IRScope,
  mark: Pick<IRPlotMark, 'id' | 'type'>,
  markContext: CoreMarkLoweringContext | undefined,
): IRScope => {
  const markProvenance = markContext?.provenance;
  const explicitId =
    mark.id !== undefined && markContext !== undefined
      ? formatMarkLayerId(markContext.plotId ?? markProvenance?.context.plotId, mark.id, markContext.markIndex)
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

/** 按真实实例身份为节点或完整路径登记并挂载稳定锚点 `id`；未配置锚点规则时原样返回 */
export const attachMarkAnchor = <T extends IRNode | IRPath>(
  node: T,
  mark: IRPlotMark,
  instance: MarkInstance,
  ctx: CoreMarkLoweringContext | undefined,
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
