import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';

import type {
  CellGeometry,
  CellProjectionOptions,
  CoordinateCell,
  CoordinateFrame,
  IntervalContext,
  MarkChannels,
  PositionScale,
} from '../../../contract';
import {
  getChannelField,
  getChannelValueEvaluator,
  getIntervalExtentBound,
  getIntervalGroupField,
  mapPositionInput,
  PositionScaleContinuity,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { canProjectCell, projectCoordinateCell } from '../../../geometry';
import type { IRPlotIntervalMark, IRPlotMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { mapRoleValue } from '../_shared';
import type { MarkDefinition } from '../types';

type IntervalRoleContext = NonNullable<IntervalContext['byRole'][DimensionRole]>;

/** 判断运行时位置比例尺是否属于离散带宽比例尺；手写测试桩省略 `continuity` 时回退 `bandwidth > 0` */
const isDiscretePositionScale = (scale: PositionScale): boolean =>
  scale.continuity !== undefined ? scale.continuity === PositionScaleContinuity.Discrete : scale.bandwidth > 0;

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

/** 构造区间图元分组子带摆放上下文供下沉与定位器共用；仅在声明 `bounds.<role>.group` 的角色上构建，缺少 `roleScales` 或无正带宽时抛出 `RetikzPlotError` */
export const buildIntervalContext = (
  mark: IRPlotIntervalMark,
  frame: CoordinateFrame,
  rows: Array<DataRecord>,
): IntervalContext | undefined => {
  const byRole: IntervalContext['byRole'] = {};

  for (const role of frame.roles) {
    const group = getIntervalGroupField(mark, role);
    if (group === undefined) continue;
    const scale = frame.roleScales?.[role];
    if (scale === undefined) {
      throw new RetikzPlotError(
        `plot: interval mark under the ${frame.type} coordinate system requires roleScales.${role} to build grouped band cells`,
      );
    }
    if (!Number.isFinite(scale.bandwidth) || (scale.bandwidth <= 0 && (rows.length > 0 || scale.domain().length > 0))) {
      throw new RetikzPlotError(
        `plot: interval mark bounds.${role}.group requires a band scale with positive bandwidth on role "${role}"`,
      );
    }

    byRole[role] = buildBandContext(scale.bandwidth, group, rows);
  }

  return Object.keys(byRole).length === 0 ? undefined : { byRole };
};

/** 取某行的 group 子带序号（值不在 rank 表或非标量时回退为 0，与 lowering 兜底一致） */
const subBandIndexOf = (ctx: IntervalRoleContext, row: DataRecord | undefined): number => {
  if (ctx.group === undefined || row === undefined) return 0;
  const series = readFieldPath(row, ctx.group);
  return (typeof series === 'string' || typeof series === 'number' ? ctx.seriesRank.get(series) : undefined) ?? 0;
};

type RoleOutputIntervalOptions = Readonly<{
  frame: CoordinateFrame;
  ctx?: IntervalContext;
}>;

/** 将单轴区间编码与比例尺计算为输出空间区间 `[lo, hi]`；非有限时返回 `null` */
const roleOutputIntervalOf = (
  role: DimensionRole,
  scale: PositionScale,
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  { frame, ctx }: RoleOutputIntervalOptions,
): NumericRange | null => {
  const extent = getIntervalExtentBound(mark, role);
  if (extent !== undefined) {
    const lo = mapPositionInput(extent.from, scale, row);
    const hi = mapPositionInput(extent.to, scale, row);
    return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
  }

  const group = getIntervalGroupField(mark, role);
  if (group !== undefined || isDiscretePositionScale(scale)) {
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
      const index = subBandIndexOf(bandCtx, row);
      const start = center - bandCtx.bandwidth / 2 + index * bandCtx.subWidth;
      return [start, start + bandCtx.subWidth];
    }

    return [center - scale.bandwidth / 2, center + scale.bandwidth / 2];
  }

  const base = scale.coordinate(0);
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
  const roleOptions: RoleOutputIntervalOptions = { frame, ctx };
  for (const role of frame.roles) {
    const scale = frame.roleScales?.[role];
    if (scale === undefined) {
      throw new RetikzPlotError(
        `plot: interval mark under the ${frame.type} coordinate system requires roleScales.${role} to build cells`,
      );
    }

    const interval = roleOutputIntervalOf(role, scale, mark, row, roleOptions);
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
    const resolver = getChannelValueEvaluator(channels, channelName);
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

const fallbackCellProjectionOf = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  cellProjectionChannels: Readonly<Record<string, string>> | undefined,
  parseCell: ((params: JsonObject) => JsonObject) | undefined,
  staticProjection: JsonObject | undefined,
): JsonObject | undefined => {
  const customChannels = mark.encodings?.channels;
  if (cellProjectionChannels === undefined || customChannels === undefined || row === undefined) {
    return staticProjection;
  }

  let merged: JsonObject | undefined;
  for (const channelName in cellProjectionChannels) {
    if (!Object.hasOwn(cellProjectionChannels, channelName) || !Object.hasOwn(customChannels, channelName)) continue;
    const optionKey = cellProjectionChannels[channelName];
    const binding = customChannels[channelName];
    const raw = readFieldPath(row, getChannelField(binding));
    if (raw === undefined || raw === null) continue;
    const candidate: JsonObject = { ...(merged ?? staticProjection ?? {}), [optionKey]: raw as JsonValue };
    if (parseCell !== undefined) {
      try {
        merged = parseCell(candidate);
      } catch {
        continue;
      }
    } else {
      merged = candidate;
    }
  }

  return merged ?? staticProjection;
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

/** `projectIntervalCellGeometry` 的可选预解析上下文（避免循环内重复校验 `properties.projection` 或绕过通道比例尺） */
export type IntervalCellGeometryOptions = Readonly<{
  /** 已通过当前坐标系校验的静态投影参数，传入后跳过重复校验 */
  validatedStaticParams?: JsonObject | null;
  /** 当前坐标系的单元投影参数校验函数（未提供 `validatedStaticParams` 且图元声明 `properties.projection` 时消费） */
  parseCell?: (params: JsonObject) => JsonObject;
  /** 当前坐标系的伴生单元投影通道映射表 */
  cellProjectionChannels?: Readonly<Record<string, string>>;
  /** 已解析的图元通道；提供时优先按比例尺与自定义解析器读取伴生投影通道 */
  channels?: MarkChannels;
  /** 已预解析的伴生单元投影通道解析器列表（传入后跳过按行重复收集） */
  projectionResolvers?: ReadonlyArray<CellProjectionResolverEntry>;
  /** 显式覆盖整行投影参数 */
  paramsOverride?: JsonObject;
}>;

/** 计算单行区间图元在当前坐标帧中投影得到的单元几何形态；`properties.projection` 不被当前坐标系支持或校验失败时抛出 `RetikzPlotError` */
export const projectIntervalCellGeometry = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx: IntervalContext | undefined,
  options?: IntervalCellGeometryOptions,
): CellGeometry | null => {
  if (!canProjectCell(frame)) return null;
  const staticProjection = ((): JsonObject | undefined => {
    if (options?.paramsOverride !== undefined) return undefined;
    if (options?.validatedStaticParams !== undefined) return options.validatedStaticParams ?? undefined;
    const rawProjection = mark.properties?.projection;
    if (rawProjection === undefined) return undefined;
    if (options?.parseCell === undefined) {
      throw new RetikzPlotError(`plot: cell projection options are not supported under "${frame.type}" coordinate`);
    }
    return options.parseCell(rawProjection);
  })();
  const cell = buildMarkCell(mark, row, frame, ctx);
  if (!cell) return null;
  const projection =
    options?.paramsOverride ??
    (options?.projectionResolvers !== undefined
      ? mergeRowCellProjection(staticProjection, options.projectionResolvers, row)
      : options?.channels !== undefined
        ? mergeRowCellProjection(
            staticProjection,
            collectCellProjectionResolvers(mark, options.cellProjectionChannels, options.channels),
            row,
          )
        : fallbackCellProjectionOf(mark, row, options?.cellProjectionChannels, options?.parseCell, staticProjection));
  const connection = mark.properties?.connection;
  const cornerRadius = mark.properties?.cornerRadius;
  return projectCoordinateCell(frame, cell, buildCellProjectionOptions(connection, projection, cornerRadius));
};

/** 内置 interval mark 纯领域 definition（字段收集归 `resolve/mark`，Core IR 下沉归 `pipeline/mark`） */
export const intervalMarkDefinition: MarkDefinition<IRPlotIntervalMark> = {
  host: 'node',
  supportsCellProjection: true,
};
