import type {
  CssColorValue,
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

import type { CellGeometry, MarkInstance } from '../../../contract';
import { expandLabelEntries, getMarkChannelEncoding, getUnencodedMarkProperty } from '../../../resolve';
import type { IRPlotMark, IRPlotMarkNodeLabel, IRPlotMarkPathLabel } from '../../../schemas';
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
import { applyBuiltinNodeLabelChannels, applyBuiltinPathLabelChannels } from './builtin-channels';
import type { MarkLowerContext, MarkLowerEmittedEntry, MarkLowerEmittedLabel, MarkLowerOutput } from './contract';

/** 折线默认描边宽度（user units） */
export const LINE_STROKE_WIDTH = 2;

/** 无 color 编码时的回退填充 */
export const DEFAULT_FILL: CssColorValue = 'currentColor';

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
  if (!(options?.omitStringShape === true && typeof geometry.shape === 'string')) {
    node.shape = geometry.shape;
  }
  if (geometry.minimumSize !== undefined) {
    node.layout = {
      minimumSize: typeof geometry.minimumSize === 'number' ? geometry.minimumSize : { ...geometry.minimumSize },
    };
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

/** 构造已下沉单条数据项正向定位事实的输入参数 */
export type BuildRenderedDatumFactInput = Readonly<{
  basePosition: Position;
  entity: Pick<IRNode | IRPath | IRScope, 'meta' | 'id'>;
  transformedIndex: number | undefined;
  markIndex: number;
  markLayerMeta: JsonObject | undefined;
  ctx: CoreMarkLoweringContext | undefined;
}>;

/** 构造已下沉单条数据项的正向定位事实；未启用定位收集或数据项溯源时返回 `undefined` */
export const buildRenderedDatumFact = ({
  basePosition,
  entity,
  transformedIndex,
  markIndex,
  markLayerMeta,
  ctx,
}: BuildRenderedDatumFactInput): RenderedDatumFact | undefined => {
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

/** 逐行 fill / stroke 通道应用选项 */
export type ItemFillStrokeOptions = Readonly<{
  hasFillEncoding: boolean;
  authoredFill?: IRPaintValue;
  hasStrokeEncoding: boolean;
  authoredStroke?: IRPaintValue;
}>;

/** 从节点类图元声明构建共享的逐行 fill / stroke 应用选项 */
export const buildItemFillStrokeOptions = (
  mark: Pick<IRPlotMark, 'encodings' | 'properties'>,
  hasColorEncoding: boolean,
): ItemFillStrokeOptions => ({
  hasFillEncoding: mark.encodings?.fill !== undefined && !hasColorEncoding,
  authoredFill: mark.properties?.fill,
  hasStrokeEncoding: mark.encodings?.stroke !== undefined,
  authoredStroke: mark.properties?.stroke,
});

/** 按逐行 fill / stroke 通道（及编码缺值回退常量）更新节点样式 */
export const applyItemFillStroke = (
  node: IRNode,
  itemIndex: number,
  context: Pick<MarkLowerContext, 'readItemChannel'>,
  { hasFillEncoding, authoredFill, hasStrokeEncoding, authoredStroke }: ItemFillStrokeOptions,
): void => {
  if (hasFillEncoding) {
    const fill = (context.readItemChannel(itemIndex, 'fill') as IRPaintValue | undefined) ?? authoredFill;
    if (fill !== undefined) node.style = { ...node.style, fill };
  }
  if (hasStrokeEncoding) {
    const stroke = (context.readItemChannel(itemIndex, 'stroke') as IRPaintValue | undefined) ?? authoredStroke;
    if (stroke !== undefined) node.style = { ...node.style, stroke };
  }
};

/** 将节点类图元的已发射条目组装为结构化 `MarkLowerOutput`（按色分组子作用域或单层默认样式） */
export const buildNodeMarkOutput = (
  placed: ReadonlyArray<Readonly<{ color: CssColorValue | undefined; entry: MarkLowerEmittedEntry }>>,
  {
    hasColorEncoding,
    styleFor,
    defaultColor = DEFAULT_FILL,
  }: Readonly<{
    hasColorEncoding: boolean;
    styleFor: (color: IRPaintValue) => IRNodeDefault;
    defaultColor?: IRPaintValue;
  }>,
): MarkLowerOutput => {
  if (placed.length === 0) return null;

  if (!hasColorEncoding) {
    return {
      defaults: { node: styleFor(defaultColor) },
      entries: placed.map(item => item.entry),
    };
  }

  const groups = new Map<CssColorValue, Array<MarkLowerEmittedEntry>>();
  for (const item of placed) {
    const fill = item.color ?? DEFAULT_FILL;
    const bucket = groups.get(fill);
    if (bucket) bucket.push(item.entry);
    else groups.set(fill, [item.entry]);
  }

  return {
    groups: [...groups].map(([fill, entries]) => ({
      defaults: { node: styleFor(fill) },
      entries,
    })),
  };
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

/** 装饰数据项节点、路径或复合作用域所需的单行来源上下文 */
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

/** 在来源追踪开启时为数据项节点、路径或复合作用域附加逐数据项 `meta` 与稳定 `id` */
export const decorateDatum = <T extends IRNode | IRPath | IRScope>(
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
    decorated.meta = buildDatumMeta(context.dataReference, {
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

const omitDisplayFormat = <T extends { text?: unknown; displayFormat?: unknown }>(
  label: T,
): Omit<T, 'displayFormat'> => {
  const { displayFormat: _displayFormat, ...rest } = label;
  void _displayFormat;
  return rest;
};

/** 附属标签构建结果：同时保留写入 Core IR 的字段值与按原始声明索引排列的标签引用列表 */
export type BuiltMarkLabels<TOutput extends IRNodeLabel | IRPathLabel> = Readonly<{
  value: TOutput | Array<TOutput>;
  labels: ReadonlyArray<MarkLowerEmittedLabel>;
}>;

const buildMarkLabels = <
  TSource extends IRPlotMarkNodeLabel | IRPlotMarkPathLabel,
  TOutput extends IRNodeLabel | IRPathLabel,
>(
  labels: string | TSource | ReadonlyArray<string | TSource> | undefined,
  itemIndex: number,
  context: Pick<MarkLowerContext, 'mark' | 'readItemLabelText' | 'readItemLabelChannel'>,
  construct: (label: TSource, text: IRTextBlock) => TOutput,
  applyBuiltinChannels: (
    label: TOutput,
    itemIndex: number,
    labelIndex: number,
    context: Pick<MarkLowerContext, 'readItemLabelChannel'>,
  ) => void,
): BuiltMarkLabels<TOutput> | undefined => {
  const encodings = context.mark.encodings?.label;
  const hosts = expandLabelEntries(labels);
  const bindings = expandLabelEntries(encodings);
  const labelCount = Math.max(hosts.length, bindings.length);
  if (labelCount === 0) return undefined;

  const resolved: Array<TOutput> = [];
  const emitted: Array<MarkLowerEmittedLabel> = [];
  for (let index = 0; index < labelCount; index += 1) {
    const label = (hosts[index] ?? {}) as TSource;
    const text = context.readItemLabelText(itemIndex, index);
    if (text === undefined) continue;
    const output = construct(label, text);
    applyBuiltinChannels(output, itemIndex, index, context);
    resolved.push(output);
    emitted.push({ index, label: output });
  }

  if (resolved.length === 0) return undefined;
  return {
    value: resolved.length === 1 ? resolved[0] : resolved,
    labels: emitted,
  };
};

/** 将图元的节点标签配置与字段编码解析为 Core 节点标签，并保留每个标签的原始 0-based 声明索引 */
export const buildNodeMarkLabels = (
  labels: string | IRPlotMarkNodeLabel | ReadonlyArray<string | IRPlotMarkNodeLabel> | undefined,
  itemIndex: number,
  context: Pick<MarkLowerContext, 'mark' | 'readItemLabelText' | 'readItemLabelChannel'>,
): BuiltMarkLabels<IRNodeLabel> | undefined =>
  buildMarkLabels<IRPlotMarkNodeLabel, IRNodeLabel>(
    labels,
    itemIndex,
    context,
    (label, text) => ({ ...omitDisplayFormat(label), text }),
    applyBuiltinNodeLabelChannels,
  );

/** 将图元的路径标签配置与字段编码解析为 Core 路径标签，并保留每个标签的原始 0-based 声明索引 */
export const buildGeometryMarkLabels = (
  labels: string | IRPlotMarkPathLabel | ReadonlyArray<string | IRPlotMarkPathLabel> | undefined,
  itemIndex: number,
  context: Pick<MarkLowerContext, 'mark' | 'readItemLabelText' | 'readItemLabelChannel'>,
): BuiltMarkLabels<IRPathLabel> | undefined =>
  buildMarkLabels<IRPlotMarkPathLabel, IRPathLabel>(
    labels,
    itemIndex,
    context,
    (label, text) => ({ ...omitDisplayFormat(label), text }),
    applyBuiltinPathLabelChannels,
  );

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
  /** 在逐行通道写入前应用静态标量与样式基线 */
  applyBase: (node: IRNode) => void;
  /** 若对象型静态 shape 需作为编码缺值回退，则在通道写入后仅于 `node.shape === undefined` 时克隆写入 */
  applyDeferredShape?: (node: IRNode) => void;
}>;

/** 按图元一次性预解析静态 Node 属性，无静态属性时返回 `undefined` */
export const makeStaticNodeApplier = (mark: IRPlotMark): StaticNodeApplier | undefined => {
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
export const makeStaticPathApplier = (mark: IRPlotMark): ((path: IRPath) => void) | undefined => {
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
