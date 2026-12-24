import type {
  IRChild,
  IRContextualColor,
  IRNode,
  IRNodeDefault,
  IRNodeLabel,
  IRPaintValue,
  IRPath,
  IRPathLabel,
  IRScope,
  IRShapeValue,
} from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { readSourceIndex, readSourceIndices } from '@retikz/data';

import type {
  AnchorOwner,
  ChannelValueResolver,
  MarkChannels,
  MarkInstance,
  MarkLoweringContext,
  MarkProvenance,
  PlotFieldCollector,
} from '../../../contract';
import {
  authoredMarkProperty,
  datumMeta,
  isChannelBinding,
  labelEncodingBindings,
  labelEntries,
  markChannelEncoding,
  markLayerId,
  markLayerMeta,
  markPositionInputs,
  markProperty,
  positionField,
} from '../../../contract';
import type {
  IRPlotAnchorId,
  IRPlotLabelEncoding,
  IRPlotMark,
  IRPlotMarkNodeLabel,
  IRPlotMarkPathLabel,
} from '../../../schemas';
import { PlotMark } from '../../../schemas';
import { labelOf } from '../../channel';

/** 折线默认描边宽度（user units） */
export const LINE_STROKE_WIDTH = 2;

/** 无 color 编码时的回退填充 */
export const DEFAULT_FILL = 'currentColor';

type KnownChannelValueMap = {
  color: string;
  fill: IRPaintValue;
  stroke: IRPaintValue;
  size: number;
  strokeWidth: number;
  'ribbon.width': number;
  'ribbon.endWidth': number;
};

/** 按内置已知通道名或扩展通道名读取逐行视觉值解析器；未解析该通道时返回 `undefined` */
export function channelValueOf<TKey extends keyof KnownChannelValueMap>(
  channels: MarkChannels,
  channel: TKey,
): ChannelValueResolver<KnownChannelValueMap[TKey]> | undefined;
export function channelValueOf(channels: MarkChannels, channel: string): ChannelValueResolver | undefined;
export function channelValueOf(channels: MarkChannels, channel: string): ChannelValueResolver | undefined {
  return channels.values?.[channel];
}

/** 将已就位节点按填充颜色分组，并为每组生成共享 `defaults.node` 样式的子 Scope */
export const colorGroupedScope = (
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

/** 收集图元上未被字段编码覆盖、可提升为节点默认样式的描边与透明度常量 */
export const constantNodeStyleOverrides = (mark: IRPlotMark): Partial<IRNodeDefault> => {
  const stroke = markProperty<IRPaintValue>(mark, 'stroke');
  const strokeWidth = markProperty<number>(mark, 'strokeWidth');
  const opacity = Object.fromEntries(
    (['opacity', 'fillOpacity', 'strokeOpacity'] as const).flatMap((target, index) => {
      const value = markProperty<number>(mark, target);
      return value === undefined ? [] : [[['overall', 'fill', 'stroke'][index], value]];
    }),
  );

  return {
    style: {
      ...(stroke === undefined ? {} : { stroke }),
      ...(strokeWidth === undefined ? {} : { strokeWidth }),
      ...(Object.keys(opacity).length === 0 ? {} : { opacity }),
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
    decorated.meta = datumMeta(context, {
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

type LabelText = IRNodeLabel['text'];

type MarkLabelFieldSource = string | IRPlotLabelEncoding | ReadonlyArray<string | IRPlotLabelEncoding> | undefined;

/** 解析图元标签时的可选行数据、通道解析器与编码上下文 */
export type MarkLabelBuildOptions = Readonly<{
  /** 当前数据行；独立实例省略 */
  row?: DataRecord;
  /** 首标签内容通道的逐行解析函数 */
  labelResolver?: ChannelValueResolver<LabelText>;
  /** 标签字段编码配置 */
  encodings?: MarkLabelFieldSource;
  /** 已解析的图元通道集合（含标签叶子样式投递） */
  channels?: MarkChannels;
}>;

const omitDisplayFormat = <T extends { text?: unknown; displayFormat?: unknown }>(
  label: T,
): Omit<T, 'displayFormat'> => {
  const { displayFormat: _displayFormat, ...rest } = label;
  void _displayFormat;
  return rest;
};

const textForLabel = (
  label: IRPlotMarkNodeLabel | IRPlotMarkPathLabel,
  row: DataRecord | undefined,
  labelResolver: ChannelValueResolver<LabelText> | undefined,
  field?: string,
): LabelText | undefined => {
  if (row === undefined) return label.text;
  if (labelResolver !== undefined) return labelResolver(row);
  return labelOf(label.text, row, { field, displayFormat: label.displayFormat });
};

const collapseResolvedLabels = <T>(labels: Array<T>): T | Array<T> | undefined => {
  if (labels.length === 0) return undefined;
  return labels.length === 1 ? labels[0] : labels;
};

const groupLabelDeliveries = <TDelivery extends { index: number }>(
  deliveries: ReadonlyArray<TDelivery>,
  labelCount: number,
): ReadonlyMap<number, Array<TDelivery>> | undefined => {
  if (labelCount <= 1 || deliveries.length === 0) return undefined;
  const grouped = new Map<number, Array<TDelivery>>();
  for (const delivery of deliveries) {
    const bucket = grouped.get(delivery.index);
    if (bucket !== undefined) bucket.push(delivery);
    else grouped.set(delivery.index, [delivery]);
  }
  return grouped;
};

/** 将图元的节点标签配置与字段编码解析为 Core 节点标签 */
export const buildNodeMarkLabels = (
  labels: string | IRPlotMarkNodeLabel | ReadonlyArray<string | IRPlotMarkNodeLabel> | undefined,
  options?: MarkLabelBuildOptions,
): IRNode['label'] | undefined => {
  const encodings = options?.encodings;
  if (labels === undefined && encodings === undefined) return undefined;
  const row = options?.row;
  const labelResolver = options?.labelResolver;
  const channels = options?.channels;
  const bindings = labelEntries(encodings);
  const hosts = labelEntries(labels);
  const labelCount = Math.max(hosts.length, bindings.length);
  const nodeDeliveries =
    row === undefined
      ? []
      : (channels?.labelDeliveries ?? []).filter(
          (delivery): delivery is Extract<NonNullable<MarkChannels['labelDeliveries']>[number], { host: 'node' }> =>
            delivery.host === 'node',
        );
  const grouped = groupLabelDeliveries(nodeDeliveries, labelCount);

  const resolved = Array.from({ length: labelCount }, (_, index) => hosts[index] ?? {}).flatMap(
    (label, index): Array<IRNodeLabel> => {
      const resolver = index === 0 && labelResolver !== undefined ? labelResolver : channels?.labelTexts?.[index];
      const text = textForLabel(label, row, resolver, bindings[index]?.text);
      if (text === undefined) return [];
      const output: IRNodeLabel = { ...omitDisplayFormat(label), text };
      if (row !== undefined) {
        const list = grouped !== undefined ? (grouped.get(index) ?? []) : nodeDeliveries;
        for (const delivery of list) {
          if (grouped !== undefined || delivery.index === index) delivery.apply(output, row);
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
  const row = options?.row;
  const labelResolver = options?.labelResolver;
  const channels = options?.channels;
  const bindings = labelEntries(encodings);
  const hosts = labelEntries(labels);
  const labelCount = Math.max(hosts.length, bindings.length);
  const pathDeliveries =
    row === undefined
      ? []
      : (channels?.labelDeliveries ?? []).filter(
          (delivery): delivery is Extract<NonNullable<MarkChannels['labelDeliveries']>[number], { host: 'path' }> =>
            delivery.host === 'path',
        );
  const grouped = groupLabelDeliveries(pathDeliveries, labelCount);

  const resolved = Array.from({ length: labelCount }, (_, index) => hosts[index] ?? {}).flatMap(
    (label, index): Array<IRPathLabel> => {
      const resolver = index === 0 && labelResolver !== undefined ? labelResolver : channels?.labelTexts?.[index];
      const text = textForLabel(label, row, resolver, bindings[index]?.text);
      if (text === undefined) return [];
      const output: IRPathLabel = { ...omitDisplayFormat(label), text };
      if (row !== undefined) {
        const list = grouped !== undefined ? (grouped.get(index) ?? []) : pathDeliveries;
        for (const delivery of list) {
          if (grouped !== undefined || delivery.index === index) delivery.apply(output, row);
        }
      }

      return [output];
    },
  );
  return collapseResolvedLabels(resolved);
};

/** 当位置图元配置了标签且当前行解析出内容时，将 Core 节点标签挂载到数据项节点 */
export const attachDatumLabel = (
  node: IRNode,
  mark: IRPlotMark,
  row: DataRecord,
  labelResolver: ChannelValueResolver<LabelText> | undefined,
  channels?: MarkChannels,
): IRNode => {
  if (mark.properties?.label === undefined && mark.encodings?.label === undefined) return node;

  const label = buildNodeMarkLabels(
    mark.properties?.label as string | IRPlotMarkNodeLabel | ReadonlyArray<string | IRPlotMarkNodeLabel> | undefined,
    { row, labelResolver, encodings: mark.encodings?.label, channels },
  );

  return label === undefined ? node : { ...node, label };
};

const authoredOpacityFactors = (mark: IRPlotMark): { overall?: number; fill?: number; stroke?: number } | undefined => {
  const overall = authoredMarkProperty<number>(mark, 'opacity');
  const fill = authoredMarkProperty<number>(mark, 'fillOpacity');
  const stroke = authoredMarkProperty<number>(mark, 'strokeOpacity');
  if (overall === undefined && fill === undefined && stroke === undefined) return undefined;
  return {
    ...(overall === undefined ? {} : { overall }),
    ...(fill === undefined ? {} : { fill }),
    ...(stroke === undefined ? {} : { stroke }),
  };
};

/** 预解析图元静态 Node 属性；返回前后置应用器以避免逐行重复查询与对象形状双重克隆 */
export type StaticNodeApplier = Readonly<{
  /** 在逐行通道投递前写入静态标量与样式基线 */
  applyBase: (node: IRNode) => void;
  /** 若对象型静态 shape 需作为编码缺值回退，则在投递后仅于 `node.shape === undefined` 时克隆写入 */
  applyDeferredShape?: (node: IRNode) => void;
}>;

/** 按图元与节点形态一次性预解析静态 Node 属性，无静态属性时返回 `undefined` */
export const createStaticNodeApplier = (
  mark: IRPlotMark,
  nodeKind: 'pointGlyph' | 'pointText' | 'cell',
): StaticNodeApplier | undefined => {
  const cornerRadius = authoredMarkProperty<number>(mark, 'cornerRadius');
  const scale = authoredMarkProperty<IRNode['scale']>(mark, 'scale');
  const boundary = authoredMarkProperty<IRNode['boundary']>(mark, 'boundary');
  const zIndex = authoredMarkProperty<number>(mark, 'zIndex');
  const rotate = authoredMarkProperty<number>(mark, 'rotate');
  const shape = nodeKind === 'pointGlyph' ? authoredMarkProperty<IRShapeValue>(mark, 'shape') : undefined;
  const deferObjectShape =
    shape !== undefined && typeof shape !== 'string' && markChannelEncoding(mark, 'shape') !== undefined;
  const animations = authoredMarkProperty<IRNode['animations']>(mark, 'animations');
  const paintOnly = authoredMarkProperty<IRNode['paintOnly']>(mark, 'paintOnly');
  const pointerEvents = authoredMarkProperty<IRNode['pointerEvents']>(mark, 'pointerEvents');

  const opacity = authoredOpacityFactors(mark);
  const strokeWidth =
    nodeKind === 'pointGlyph' || nodeKind === 'cell' ? authoredMarkProperty<number>(mark, 'strokeWidth') : undefined;
  const dashed = authoredMarkProperty<boolean>(mark, 'dashed');
  const dashPattern = authoredMarkProperty<Array<number>>(mark, 'dashPattern');
  const textColor = nodeKind === 'pointText' ? authoredMarkProperty<IRContextualColor>(mark, 'textColor') : undefined;
  const fillRule = authoredMarkProperty<NonNullable<IRNode['style']>['fillRule']>(mark, 'fillRule');
  const dotted = authoredMarkProperty<boolean>(mark, 'dotted');
  const dashOffset = authoredMarkProperty<number>(mark, 'dashOffset');
  const lineCap = authoredMarkProperty<NonNullable<IRNode['style']>['lineCap']>(mark, 'lineCap');
  const lineJoin = authoredMarkProperty<NonNullable<IRNode['style']>['lineJoin']>(mark, 'lineJoin');
  const font =
    nodeKind === 'cell' ? undefined : authoredMarkProperty<NonNullable<IRNode['style']>['font']>(mark, 'font');
  const shadow = authoredMarkProperty<NonNullable<IRNode['style']>['shadow']>(mark, 'shadow');
  const blendMode = authoredMarkProperty<NonNullable<IRNode['style']>['blendMode']>(mark, 'blendMode');
  const staticStyle =
    opacity !== undefined ||
    strokeWidth !== undefined ||
    dashed !== undefined ||
    dashPattern !== undefined ||
    textColor !== undefined ||
    fillRule !== undefined ||
    dotted !== undefined ||
    dashOffset !== undefined ||
    lineCap !== undefined ||
    lineJoin !== undefined ||
    font !== undefined ||
    shadow !== undefined ||
    blendMode !== undefined
      ? {
          ...(opacity === undefined ? {} : { opacity }),
          ...(strokeWidth === undefined ? {} : { strokeWidth }),
          ...(dashed === undefined ? {} : { dashed }),
          ...(dashPattern === undefined ? {} : { dashPattern }),
          ...(textColor === undefined ? {} : { textColor }),
          ...(fillRule === undefined ? {} : { fillRule }),
          ...(dotted === undefined ? {} : { dotted }),
          ...(dashOffset === undefined ? {} : { dashOffset }),
          ...(lineCap === undefined ? {} : { lineCap }),
          ...(lineJoin === undefined ? {} : { lineJoin }),
          ...(font === undefined ? {} : { font }),
          ...(shadow === undefined ? {} : { shadow }),
          ...(blendMode === undefined ? {} : { blendMode }),
        }
      : undefined;

  const textAlign =
    nodeKind === 'cell'
      ? undefined
      : authoredMarkProperty<NonNullable<IRNode['layout']>['textAlign']>(mark, 'textAlign');
  const lineHeight = nodeKind === 'cell' ? undefined : authoredMarkProperty<number>(mark, 'lineHeight');
  const maxTextWidth = nodeKind === 'cell' ? undefined : authoredMarkProperty<number>(mark, 'maxTextWidth');
  const textWrap =
    nodeKind === 'cell' ? undefined : authoredMarkProperty<NonNullable<IRNode['layout']>['textWrap']>(mark, 'textWrap');
  const textOverflow =
    nodeKind === 'cell'
      ? undefined
      : authoredMarkProperty<NonNullable<IRNode['layout']>['textOverflow']>(mark, 'textOverflow');
  const width = nodeKind === 'cell' ? undefined : authoredMarkProperty<number>(mark, 'width');
  const authoredSize = nodeKind === 'pointGlyph' ? authoredMarkProperty<number>(mark, 'size') : undefined;
  const minimumSize =
    authoredSize !== undefined
      ? authoredSize * Math.SQRT2
      : nodeKind === 'cell'
        ? undefined
        : authoredMarkProperty<NonNullable<IRNode['layout']>['minimumSize']>(mark, 'minimumSize');
  const padding = authoredMarkProperty<NonNullable<IRNode['layout']>['padding']>(mark, 'padding');
  const margin = authoredMarkProperty<NonNullable<IRNode['layout']>['margin']>(mark, 'margin');
  const staticLayout =
    textAlign !== undefined ||
    lineHeight !== undefined ||
    maxTextWidth !== undefined ||
    textWrap !== undefined ||
    textOverflow !== undefined ||
    width !== undefined ||
    minimumSize !== undefined ||
    padding !== undefined ||
    margin !== undefined
      ? {
          ...(textAlign === undefined ? {} : { textAlign }),
          ...(lineHeight === undefined ? {} : { lineHeight }),
          ...(maxTextWidth === undefined ? {} : { maxTextWidth }),
          ...(textWrap === undefined ? {} : { textWrap }),
          ...(textOverflow === undefined ? {} : { textOverflow }),
          ...(width === undefined ? {} : { width }),
          ...(minimumSize === undefined ? {} : { minimumSize }),
          ...(padding === undefined ? {} : { padding }),
          ...(margin === undefined ? {} : { margin }),
        }
      : undefined;

  const hasBase =
    cornerRadius !== undefined ||
    scale !== undefined ||
    boundary !== undefined ||
    zIndex !== undefined ||
    rotate !== undefined ||
    (shape !== undefined && !deferObjectShape) ||
    animations !== undefined ||
    paintOnly !== undefined ||
    pointerEvents !== undefined ||
    staticStyle !== undefined ||
    staticLayout !== undefined;

  if (!hasBase && !deferObjectShape) return undefined;

  return {
    applyBase: node => {
      if (cornerRadius !== undefined) node.cornerRadius = cornerRadius;
      if (scale !== undefined) node.scale = scale;
      if (boundary !== undefined) node.boundary = boundary;
      if (zIndex !== undefined) node.zIndex = zIndex;
      if (rotate !== undefined) node.rotate = rotate;
      if (shape !== undefined && !deferObjectShape) {
        node.shape = typeof shape === 'string' ? shape : structuredClone(shape);
      }
      if (animations !== undefined) node.animations = animations;
      if (paintOnly !== undefined) node.paintOnly = paintOnly;
      if (pointerEvents !== undefined) node.pointerEvents = pointerEvents;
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
export const applyStaticNodeProperties = (
  node: IRNode,
  mark: IRPlotMark,
  nodeKind: 'pointGlyph' | 'pointText' | 'cell',
): void => {
  const applier = createStaticNodeApplier(mark, nodeKind);
  if (applier === undefined) return;
  applier.applyBase(node);
  applier.applyDeferredShape?.(node);
};

/** 按图元一次性预解析静态 Path 属性，无静态属性时返回 `undefined` */
export const createStaticPathApplier = (mark: IRPlotMark): ((path: IRPath) => void) | undefined => {
  const cornerRadius = authoredMarkProperty<number>(mark, 'cornerRadius');
  const rotate = authoredMarkProperty<number>(mark, 'rotate');
  const scale = authoredMarkProperty<IRPath['scale']>(mark, 'scale');
  const zIndex = authoredMarkProperty<number>(mark, 'zIndex');
  const animations = authoredMarkProperty<IRPath['animations']>(mark, 'animations');
  const paintOnly = authoredMarkProperty<IRPath['paintOnly']>(mark, 'paintOnly');
  const pointerEvents = authoredMarkProperty<IRPath['pointerEvents']>(mark, 'pointerEvents');

  const opacity = authoredOpacityFactors(mark);
  const strokeWidth = authoredMarkProperty<number>(mark, 'strokeWidth');
  const dashPattern = authoredMarkProperty<Array<number>>(mark, 'dashPattern');
  const fillRule = authoredMarkProperty<NonNullable<IRPath['style']>['fillRule']>(mark, 'fillRule');
  const dashOffset = authoredMarkProperty<number>(mark, 'dashOffset');
  const lineCap = authoredMarkProperty<NonNullable<IRPath['style']>['lineCap']>(mark, 'lineCap');
  const lineJoin = authoredMarkProperty<NonNullable<IRPath['style']>['lineJoin']>(mark, 'lineJoin');
  const shadow = authoredMarkProperty<NonNullable<IRPath['style']>['shadow']>(mark, 'shadow');
  const blendMode = authoredMarkProperty<NonNullable<IRPath['style']>['blendMode']>(mark, 'blendMode');
  const staticStyle =
    opacity !== undefined ||
    strokeWidth !== undefined ||
    dashPattern !== undefined ||
    fillRule !== undefined ||
    dashOffset !== undefined ||
    lineCap !== undefined ||
    lineJoin !== undefined ||
    shadow !== undefined ||
    blendMode !== undefined
      ? {
          ...(opacity === undefined ? {} : { opacity }),
          ...(strokeWidth === undefined ? {} : { strokeWidth }),
          ...(dashPattern === undefined ? {} : { dashPattern }),
          ...(fillRule === undefined ? {} : { fillRule }),
          ...(dashOffset === undefined ? {} : { dashOffset }),
          ...(lineCap === undefined ? {} : { lineCap }),
          ...(lineJoin === undefined ? {} : { lineJoin }),
          ...(shadow === undefined ? {} : { shadow }),
          ...(blendMode === undefined ? {} : { blendMode }),
        }
      : undefined;

  if (
    cornerRadius === undefined &&
    rotate === undefined &&
    scale === undefined &&
    zIndex === undefined &&
    animations === undefined &&
    paintOnly === undefined &&
    pointerEvents === undefined &&
    staticStyle === undefined
  ) {
    return undefined;
  }

  return path => {
    if (cornerRadius !== undefined) path.cornerRadius = cornerRadius;
    if (rotate !== undefined) path.rotate = rotate;
    if (scale !== undefined) path.scale = scale;
    if (zIndex !== undefined) path.zIndex = zIndex;
    if (animations !== undefined) path.animations = animations;
    if (paintOnly !== undefined) path.paintOnly = paintOnly;
    if (pointerEvents !== undefined) path.pointerEvents = pointerEvents;
    if (staticStyle !== undefined) path.style = { ...path.style, ...staticStyle };
  };
};

/** 将已解析的逐行 Node 通道值原地写入单个 Core 节点 */
export const applyNodeChannelDeliveries = (
  node: IRNode,
  mark: IRPlotMark,
  row: DataRecord,
  channels: MarkChannels,
  nodeKind: 'pointGlyph' | 'pointText' | 'cell',
  staticApplier?: StaticNodeApplier,
): void => {
  const applier = staticApplier ?? createStaticNodeApplier(mark, nodeKind);
  applier?.applyBase(node);
  for (const entry of channels.nodeDeliveries ?? []) {
    const value = entry.resolver(row);
    if (value !== undefined) entry.deliver(node, value, { mark, row, nodeKind });
  }
  applier?.applyDeferredShape?.(node);
};

/** 将已解析的逐行 Path 通道值原地写入单个 Core 路径（不含静态基线写入） */
export const applyPathChannelDeliveries = (
  path: IRPath,
  mark: IRPlotMark,
  row: DataRecord | undefined,
  channels: MarkChannels,
): void => {
  if (row === undefined) return;
  for (const entry of channels.pathDeliveries ?? []) {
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
      ? markLayerId(markContext?.plotId ?? markProvenance?.context.plotId, mark.id, layerContext.markIndex)
      : undefined;
  if (!markProvenance) return explicitId === undefined ? layer : { ...layer, id: explicitId };

  const { context, markIndex } = markProvenance;
  const id = markLayerId(context.plotId, mark.id, markIndex);

  return {
    ...layer,
    ...(id !== undefined ? { id } : {}),
    meta: markLayerMeta(mark.type, markIndex),
  };
};

/**
 * 坐标系不支持某 mark 的统一 fail-loud 文案（含 mark.type / frame.type，便于定位）
 */
export const failLoudMessage = (markType: string, frameType: string): string =>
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

/** 收集图元全部位置角色输入引用的数据字段 */
export const collectPositionRoleFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  for (const position of markPositionInputs(mark))
    for (const input of Object.values(position)) fields.addField(positionField(input));
};

/** 收集图元编码中直接声明的内置视觉通道与自定义 `channels` 扩展通道字段 */
export const collectEncodingChannelFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  const encodings = mark.encodings;
  if (encodings === undefined) return;
  for (const target of ['color', 'fill', 'stroke', 'strokeWidth', 'dashPattern', 'zIndex'] as const) {
    fields.addChannel(encodings[target]);
  }
  for (const target of ['opacity', 'fillOpacity', 'strokeOpacity'] as const) {
    fields.addChannel(markChannelEncoding(mark, target));
  }
  if ('dashed' in encodings) fields.addChannel(encodings.dashed);
  if (mark.type === PlotMark.Point) {
    fields.addChannel(mark.encodings.textColor);
    fields.addChannel(mark.encodings.size);
    fields.addChannel(mark.encodings.shape);
    fields.addChannel(mark.encodings.rotate);
  }
  for (const binding of Object.values(encodings.channels ?? {})) {
    if (isChannelBinding(binding)) fields.addChannel(binding);
  }
};

/** 收集标签内容及已声明叶子样式编码引用的数据字段 */
export const collectMarkLabelFields = (label: MarkLabelFieldSource, fields: PlotFieldCollector): void => {
  for (const entry of labelEntries(label)) {
    fields.addField(entry.text);
    for (const [, binding] of labelEncodingBindings(entry)) fields.addChannel(binding);
  }
};

/** 收集图元附属数据项标签引用的数据字段 */
export const collectDatumLabelFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  collectMarkLabelFields(mark.encodings?.label, fields);
};

/** 收集锚点 `field` 与 `template` 中 `{field:...}` 占位符引用的源字段 */
export const collectAnchorIdFields = (anchorId: IRPlotAnchorId | undefined, fields: PlotFieldCollector): void => {
  if (anchorId === undefined) return;
  if ('field' in anchorId) {
    fields.addField(anchorId.field);
    return;
  }
  if (!('template' in anchorId)) return;

  for (const match of anchorId.template.matchAll(/\{field:([^}]+)\}/g)) fields.addField(match[1]);
};

/** 收集位置类图元共用的位置、通道、标签与锚点字段依赖 */
export const collectCommonEncodingFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  collectPositionRoleFields(mark, fields);
  collectEncodingChannelFields(mark, fields);
  collectDatumLabelFields(mark, fields);
  collectAnchorIdFields(mark.anchorId, fields);
};
