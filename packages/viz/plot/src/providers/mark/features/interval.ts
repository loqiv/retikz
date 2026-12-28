import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';

import type {
  CellProjectionOptions,
  CoordinateCell,
  CoordinateFrame,
  MarkChannels,
  PositionScale,
} from '../../../contract';
import {
  coordinateRoleNames,
  getIntervalExtentBound,
  getIntervalGroupField,
  mapPositionInput,
  PositionScaleContinuity,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { canProjectCell } from '../../../geometry';
import type { IRPlotIntervalMark, IRPlotMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { mapRoleValue } from '../roles';
import type { MarkDefinition } from '../types';

type IntervalRoleContext = {
  /** 当前角色的类别带宽 */
  bandwidth: number;
  /** 分组子带字段；配置 `group` 分组时存在，否则使用整条带宽 */
  group?: string;
  /** 分组取值到子带序号的映射，按数据首次出现顺序排列 */
  seriesRank: Map<string | number, number>;
  /** 单个子带宽度；无分组时等于 `bandwidth` */
  subWidth: number;
};

/** 区间图元摆放上下文；每个区间图元构造一次并逐行复用，提供分类带宽与子带划分信息 */
export type IntervalContext = {
  /** 按坐标角色保存的分类带宽与子带划分上下文 */
  byRole: Partial<Record<DimensionRole, IntervalRoleContext>>;
};

/** 为 band role 构建摆放上下文并按 group 切分等分子带，供 lowering 与 locator 共用 */
const buildBandContext = (
  bandwidth: number,
  group: string | undefined,
  rows: Array<DataRecord>,
): IntervalRoleContext => {
  const seriesValues = group ? inferCategoryDomain(rows.map(row => readFieldPath(row, group))) : [];
  const seriesRank = new Map(seriesValues.map((series, index) => [series, index] as const));
  const subCount = seriesValues.length || 1;
  const subWidth = bandwidth / subCount;

  return { bandwidth, group, seriesRank, subWidth };
};

/** 构造区间图元分组子带摆放上下文供编译期单元投影使用（定位器直接消费下沉期正向事实）；仅在声明 `bounds.<role>.group` 的角色上构建，缺少 `frame.roles.<role>.scale` 或无正带宽时抛出 `RetikzPlotError` */
export const buildIntervalContext = (
  mark: IRPlotIntervalMark,
  frame: CoordinateFrame,
  rows: Array<DataRecord>,
): IntervalContext | undefined => {
  const byRole: IntervalContext['byRole'] = {};
  let hasRole = false;

  for (const role of coordinateRoleNames(frame.roles)) {
    const group = getIntervalGroupField(mark, role);
    if (group === undefined) continue;
    const scale = frame.roles[role]?.scale;
    if (scale === undefined) {
      throw new RetikzPlotError(
        `plot: interval mark under the ${frame.type} coordinate system requires frame.roles.${role}.scale to build grouped band cells`,
      );
    }
    if (!Number.isFinite(scale.bandwidth) || (scale.bandwidth <= 0 && (rows.length > 0 || scale.domain().length > 0))) {
      throw new RetikzPlotError(
        `plot: interval mark bounds.${role}.group requires a band scale with positive bandwidth on role "${role}"`,
      );
    }

    byRole[role] = buildBandContext(scale.bandwidth, group, rows);
    hasRole = true;
  }

  return hasRole ? { byRole } : undefined;
};

/** 将单轴区间编码与比例尺计算为输出空间区间 `[lo, hi]`；非有限时返回 `null` */
const roleOutputIntervalOf = (
  role: DimensionRole,
  scale: PositionScale,
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx: IntervalContext | undefined,
): NumericRange | null => {
  const extent = getIntervalExtentBound(mark, role);
  if (extent !== undefined) {
    const lo = mapPositionInput(extent.from, scale, row);
    const hi = mapPositionInput(extent.to, scale, row);
    return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
  }

  const group = getIntervalGroupField(mark, role);
  const isDiscrete =
    scale.continuity !== undefined ? scale.continuity === PositionScaleContinuity.Discrete : scale.bandwidth > 0;
  if (group !== undefined || isDiscrete) {
    if (group !== undefined && (!Number.isFinite(scale.bandwidth) || scale.bandwidth <= 0)) {
      throw new RetikzPlotError(
        `plot: interval mark bounds.${role}.group requires a band scale with positive bandwidth on role "${role}"`,
      );
    }
    const center = mapRoleValue(mark, role, row, scale);
    if (!Number.isFinite(center)) return null;
    if (group !== undefined) {
      const bandCtx = ctx?.byRole[role];
      if (bandCtx === undefined) {
        throw new RetikzPlotError(
          `plot: interval mark under the ${frame.type} coordinate system requires grouped band context for bounds.${role}.group`,
        );
      }
      const series = bandCtx.group !== undefined && row !== undefined ? readFieldPath(row, bandCtx.group) : undefined;
      const index =
        (typeof series === 'string' || typeof series === 'number' ? bandCtx.seriesRank.get(series) : undefined) ?? 0;
      const start = center - bandCtx.bandwidth / 2 + index * bandCtx.subWidth;
      return [start, start + bandCtx.subWidth];
    }

    return [center - scale.bandwidth / 2, center + scale.bandwidth / 2];
  }

  const base = scale.map(0);
  const value = mapRoleValue(mark, role, row, scale);
  return Number.isFinite(base) && Number.isFinite(value) ? [base, value] : null;
};

/** 按当前坐标帧为区间图元单行构造逻辑正交单元；非区间图元、坐标帧不支持或行无效时返回 `null` */
export const buildMarkCell = (
  mark: IRPlotMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx?: IntervalContext,
): CoordinateCell | null => {
  if (mark.type !== PlotMark.Interval || !canProjectCell(frame)) return null;

  const cell: CoordinateCell = {};
  for (const role of coordinateRoleNames(frame.roles)) {
    const scale = frame.roles[role]?.scale;
    if (scale === undefined) {
      throw new RetikzPlotError(
        `plot: interval mark under the ${frame.type} coordinate system requires frame.roles.${role}.scale to build cells`,
      );
    }

    const interval = roleOutputIntervalOf(role, scale, mark, row, frame, ctx);
    if (interval === null) return null;
    cell[role] = interval;
  }

  return cell;
};

/** 单条伴生单元投影通道的 `[投影参数键, 行取值函数]` 解析条目 */
export type CellProjectionResolverEntry = readonly [string, (row: DataRecord) => JsonValue | undefined];

/** 预解析当前区间图元在目标坐标系上生效的伴生单元投影通道求值器列表 */
export const collectCellProjectionResolvers = (
  mark: IRPlotIntervalMark,
  cellProjectionChannels: Readonly<Record<string, string>> | undefined,
  channels: MarkChannels | undefined,
): Array<CellProjectionResolverEntry> => {
  const projectionResolvers: Array<CellProjectionResolverEntry> = [];
  const customChannels = mark.encodings?.channels;
  if (cellProjectionChannels === undefined || customChannels === undefined || channels === undefined) {
    return projectionResolvers;
  }

  for (const channelName in cellProjectionChannels) {
    if (!Object.hasOwn(cellProjectionChannels, channelName) || !Object.hasOwn(customChannels, channelName)) continue;
    const resolver = channels.values?.[channelName];
    if (resolver !== undefined) projectionResolvers.push([cellProjectionChannels[channelName], resolver]);
  }
  return projectionResolvers;
};

/** 合并区间图元静态投影参数与逐行伴生投影通道值 */
export const mergeRowCellProjection = (
  staticProjection: JsonObject | undefined,
  projectionResolvers: ReadonlyArray<CellProjectionResolverEntry>,
  row: DataRecord | undefined,
): JsonObject | undefined => {
  if (row === undefined || projectionResolvers.length === 0) return staticProjection;

  let dynamic: JsonObject | undefined;
  for (const [optionKey, resolver] of projectionResolvers) {
    const value = resolver(row);
    if (value === undefined) continue;
    if (dynamic === undefined) dynamic = staticProjection === undefined ? {} : { ...staticProjection };
    dynamic[optionKey] = value;
  }
  return dynamic ?? staticProjection;
};

/** 构造单元投影选项对象；三项均省略时返回 undefined 避免空对象分配 */
export const buildCellProjectionOptions = (
  connection: CellProjectionOptions['connection'],
  params: JsonObject | undefined,
  cornerRadius: number | undefined,
): CellProjectionOptions | undefined => {
  if (connection === undefined && params === undefined && cornerRadius === undefined) return undefined;
  const options: CellProjectionOptions = {};
  if (connection !== undefined) options.connection = connection;
  if (params !== undefined) options.params = params;
  if (cornerRadius !== undefined) options.cornerRadius = cornerRadius;
  return options;
};

/** 内置 interval mark 纯领域 definition（字段收集归 `resolve/mark`，编译与下沉归 `pipeline/compile/mark` 与 `pipeline/lower/mark`） */
export const intervalMarkDefinition: MarkDefinition<IRPlotIntervalMark> = {
  host: 'node',
  supportsCellProjection: true,
};
