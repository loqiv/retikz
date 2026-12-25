import type { DataRecord } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import { PLOT_NAMESPACE } from '../../schemas';

/**
 * 数据来源追踪下沉上下文，贯穿展开、图元与引导组件下沉阶段
 * @description 当所有来源追踪开关均关闭时不构造该对象（传入 `undefined`），下游据此省略 `id` 与 `meta`
 */
export type ProvenanceContext = {
  /** 绘图根节点标识；存在时作为绘图内元素 `id` 的命名空间前缀 */
  plotId?: string;
  /** 数据集引用名，写入根层与逐数据项 `meta` */
  dataReference: string;
  /** 是否为每个数据项节点写入逐数据项 `meta` */
  datumProvenance: boolean;
  /** 数据项标识字段名，用于将字段值绑定为 `<plotId>.datum.<slug>` 形式的节点 `id` */
  datumIdField?: string;
};

/** 数据项标识登记器，按数据行生成 `<plotId>.datum.<slug>` 形式的唯一标识 */
export type DatumIdRegistrar = (row: DataRecord) => string;

/** 单个图元下沉时携带的来源追踪上下文 */
export type MarkProvenance = {
  /** 绘图级来源追踪上下文 */
  context: ProvenanceContext;
  /** 当前图元在 `spec.marks` 中的序号 */
  markIndex: number;
  /** 绘图级数据项标识登记器；未配置 `datumIdField` 或缺少 `plotId` 时省略 */
  registerDatumId?: DatumIdRegistrar;
};

/** 将任意值转为不含点号的安全标识路径段（点号替换为下划线） */
export const formatIdentifierSlug = (value: unknown): string => String(value).replace(/\./g, '_');

/** 将 series 或 datum 值转为可序列化为 JSON 的标量 */
const serializeMetaValue = (value: unknown): JsonValue => {
  if (value === null || typeof value === 'string' || isFiniteNumber(value) || typeof value === 'boolean') return value;
  return String(value);
};

/** 构造图元图层 Scope 的来源元数据 */
export const buildMarkLayerMeta = (markType: string, markIndex: number): JsonObject => ({
  source: PLOT_NAMESPACE,
  layer: 'mark',
  mark: markType,
  markIndex,
});

/** 构造坐标轴或网格图层 Scope 的来源元数据 */
export const buildGuideLayerMeta = (layer: 'axis' | 'grid', dimension: string): JsonObject => ({
  source: PLOT_NAMESPACE,
  layer,
  dimension,
});

/** 构造外层 Plot 根 Scope 的来源元数据 */
export const buildRootMeta = (dataReference: string): JsonObject => ({
  source: PLOT_NAMESPACE,
  dataReference,
});

/** 构造按系列分组路径的来源元数据 */
export const buildSeriesPathMeta = (markType: string, markIndex: number, series: unknown): JsonObject => ({
  source: PLOT_NAMESPACE,
  layer: 'mark',
  mark: markType,
  markIndex,
  series: serializeMetaValue(series),
});

/** 构造单个数据项来源元数据所需的输入 */
export type InputDatumMeta = Readonly<{
  /** 图元类型名 */
  markType: string;
  /** 图元在 `spec.marks` 中的序号 */
  markIndex: number;
  /** 当前行在变换后结果中的索引 */
  transformedIndex: number;
  /** 原始数据源中的单行索引 */
  sourceIndex?: number;
  /** 当前数据项所属的系列值 */
  series?: unknown;
  /** 聚合行对应的多个原始数据源索引列表；非空时优先于 `sourceIndex` */
  sourceIndices?: ReadonlyArray<number>;
}>;

/** 构造单个数据项节点的来源元数据 */
export const buildDatumMeta = (context: ProvenanceContext, input: InputDatumMeta): JsonObject => {
  const meta: JsonObject = {
    source: PLOT_NAMESPACE,
    dataReference: context.dataReference,
    mark: input.markType,
    markIndex: input.markIndex,
    transformedIndex: input.transformedIndex,
  };
  if (input.sourceIndices !== undefined && input.sourceIndices.length > 0)
    meta.sourceIndices = [...input.sourceIndices];
  else if (input.sourceIndex !== undefined) meta.sourceIndex = input.sourceIndex;
  if (input.series !== undefined) meta.series = serializeMetaValue(input.series);

  return meta;
};

/** 生成图元图层 Scope 的稳定标识 */
export const formatMarkLayerId = (
  plotId: string | undefined,
  markId: string | undefined,
  markIndex: number,
): string | undefined => {
  if (plotId === undefined) return undefined;
  return markId !== undefined ? `${plotId}.${markId}` : `${plotId}.mark.${markIndex}`;
};

/** 生成坐标轴或网格图层 Scope 标识的输入 */
export type InputGuideLayerId = Readonly<{
  /** 引导组件显式声明的标识 */
  guideId?: string;
  /** 引导图层类别（`'axis'` 或 `'grid'`） */
  layer: 'axis' | 'grid';
  /** 绑定的坐标系维度名 */
  dimension: string;
  /** 可选的坐标视图标识 */
  coordinateView?: string;
}>;

/** 生成坐标轴或网格图层 Scope 的稳定标识 */
export const formatGuideLayerId = (plotId: string | undefined, input: InputGuideLayerId): string | undefined => {
  if (plotId === undefined) return undefined;
  if (input.guideId !== undefined) {
    return input.layer === 'axis' ? `${plotId}.${input.guideId}` : `${plotId}.${input.guideId}.grid`;
  }
  if (input.coordinateView !== undefined) {
    return `${plotId}.view.${formatIdentifierSlug(input.coordinateView)}.${input.layer}.${input.dimension}`;
  }

  return `${plotId}.${input.layer}.${input.dimension}`;
};
