import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import { RetikzPlotError } from '../error';
import { PLOT_NAMESPACE } from '../schemas';

/** 数据来源追踪下沉上下文，贯穿展开、图元与引导组件下沉阶段；所有来源追踪开关均关闭时不构造该对象 */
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

type InputDatumMeta = Readonly<{
  markType: string;
  markIndex: number;
  transformedIndex: number;
  sourceIndex?: number;
  series?: unknown;
  sourceIndices?: ReadonlyArray<number>;
}>;

type InputGuideLayerId = Readonly<{
  guideId?: string;
  layer: 'axis' | 'grid';
  dimension: string;
  coordinateView?: string;
}>;

/** 将 series 或 datum 值转为可序列化为 JSON 的标量 */
const serializeMetaValue = (value: unknown): JsonValue => {
  if (value === null || typeof value === 'string' || isFiniteNumber(value) || typeof value === 'boolean') return value;
  return String(value);
};

/** 将任意值转为不含点号的安全标识路径段（点号替换为下划线） */
export const formatIdentifierSlug = (value: unknown): string => String(value).replace(/\./g, '_');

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

/** 创建跨 mark 共享的 plot 级 datum id 登记器；缺字段、重复 id 或 slug 碰撞时直接抛出错误 */
export const createDatumIdRegistrar = (datumIdField: string, plotId: string): DatumIdRegistrar => {
  const seenIds = new Map<string, unknown>();
  return (row: DataRecord): string => {
    const raw = readFieldPath(row, datumIdField);
    if (raw === undefined) {
      throw new RetikzPlotError(
        `plot: datumIdField "${datumIdField}" missing on a row; every row must carry the id field (cannot synthesize a stable anchor)`,
      );
    }

    const id = `${plotId}.datum.${formatIdentifierSlug(raw)}`;
    const prior = seenIds.get(id);
    if (prior !== undefined && prior !== raw) {
      throw new RetikzPlotError(
        `plot: datumIdField "${datumIdField}" values "${String(prior)}" and "${String(raw)}" collide to the same datum id "${id}"; anchors must be unique`,
      );
    }

    if (seenIds.has(id)) {
      throw new RetikzPlotError(
        `plot: duplicate datumIdField "${datumIdField}" value "${String(raw)}" → duplicate datum id "${id}"; anchors must be unique`,
      );
    }

    seenIds.set(id, raw);

    return id;
  };
};
