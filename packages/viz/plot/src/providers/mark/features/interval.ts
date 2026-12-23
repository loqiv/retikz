import type { IRPaintValue, IRChild, IRNode, IRNodeLabel, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';
import { DEFAULT_EPSILON, isFiniteNumber } from '@retikz/math';

import type {
  CartesianCoordinateFrame,
  CoordinateCell,
  CellGeometry,
  CoordinateFrame,
  DimensionRole,
  PlotFieldCollector,
  IntervalContext,
  MarkChannels,
  InputMarkInstance,
  MarkLoweringContext,
  PositionScale,
  PolarCoordinateFrame,
} from '../../../contract';
import {
  hasProjectCell,
  intervalExtentBoundOf,
  intervalGroupFieldOf,
  isRenderableCellGeometry,
  channelField,
  markInstances,
  mapPositionInput,
  PlotWarningCode,
  positionField,
  PositionScaleContinuity,
  runWithDiagnosticRowIndex,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotIntervalMark, IRPlotMark } from '../../../schemas';
import { IntervalMarkSchema, BuiltinPlotCoordinate, PlotMark } from '../../../schemas';
import { isCartesianCoordinateFrame, isGenericCoordinateFrame, isPolarCoordinateFrame } from '../../coordinate';
import {
  assertFixedRolesMapped,
  mappedRoleValue,
  applyNodeChannelDeliveries,
  applyStaticNodeProperties,
  attachMarkAnchor,
  attachDatumLabel,
  attachMarkLayer,
  channelDefaultOf,
  channelValueOf,
  collectCommonEncodingFields,
  collectNodeChannelFields,
  decorateDatum,
  failLoudMessage,
  nodeChannelKinds,
  buildNodeMarkLabels,
} from '../_shared';
import { cellGeometryNode, cellLayer } from '../private';
import type { MarkDefinition } from '../types';

type IntervalRoleContext = NonNullable<IntervalContext['byRole'][string]>;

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

/**
 * 构造区间图元摆放上下文，供图元下沉与定位器共用
 * @description 内置二维笛卡尔与极坐标帧构建 `x`/`y` 带宽上下文；自定义帧仅在存在分组子带时构建
 * @param mark 区间图元声明
 * @param frame 当前运行时坐标帧
 * @param rows 当前图元的数据行列表
 * @returns 区间摆放上下文；无需上下文时返回 `undefined`
 * @throws {RetikzPlotError} 当自定义坐标帧缺少分组带宽角色对应的 `roleScales` 时抛出
 */
export const buildIntervalContext = (
  mark: IRPlotIntervalMark,
  frame: CoordinateFrame,
  rows: Array<DataRecord>,
): IntervalContext | undefined => {
  if (isCartesianCoordinateFrame(frame) || isPolarCoordinateFrame(frame)) {
    const xContext = buildBandContext(frame.primary.bandwidth, intervalGroupFieldOf(mark, 'x'), rows);
    const yContext = buildBandContext(frame.secondary.bandwidth, intervalGroupFieldOf(mark, 'y'), rows);

    return { byRole: { x: xContext, y: yContext } };
  }

  if (isGenericCoordinateFrame(frame)) {
    const byRole: IntervalContext['byRole'] = {};

    for (const role of frame.roles) {
      const group = intervalGroupFieldOf(mark, role);
      if (group === undefined) continue;

      const scale = frame.roleScales?.[role];
      if (!scale) {
        throw new RetikzPlotError(
          `plot: interval mark under the ${frame.type} coordinate system requires roleScales.${role} to build grouped band cells`,
        );
      }

      byRole[role] = buildBandContext(scale.bandwidth, group, rows);
    }

    return Object.values(byRole)[0] === undefined ? undefined : { byRole };
  }

  return undefined;
};

/** 取某行的 group 子带序号（值不在 rank 表 / 非标量 → 0，与 lowering 兜底一致） */
const subBandIndexOf = (ctx: IntervalRoleContext, row: DataRecord | undefined): number => {
  if (ctx.group === undefined || row === undefined) return 0;
  const series = readFieldPath(row, ctx.group);
  return (typeof series === 'string' || typeof series === 'number' ? ctx.seriesRank.get(series) : undefined) ?? 0;
};

type RoleOutputIntervalOptions = Readonly<{
  frame: CoordinateFrame;
  ctx?: IntervalContext;
  requireGroupedContext?: boolean;
}>;

/** 将单轴区间编码与比例尺解析为输出空间区间 `[lo, hi]`；非有限时返回 `null` */
const resolveRoleOutputInterval = (
  role: DimensionRole,
  scale: PositionScale,
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  { frame, ctx, requireGroupedContext = false }: RoleOutputIntervalOptions,
): [number, number] | null => {
  const extent = intervalExtentBoundOf(mark, role);
  if (extent !== undefined) {
    const lo = mapPositionInput(extent.from, scale, row);
    const hi = mapPositionInput(extent.to, scale, row);
    return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
  }

  const group = intervalGroupFieldOf(mark, role);
  if (group !== undefined || isDiscretePositionScale(scale)) {
    const center = mappedRoleValue(mark, role, row, scale);
    if (!Number.isFinite(center)) return null;
    if (group !== undefined) {
      const bandCtx = ctx?.byRole[role];
      if (bandCtx === undefined) {
        if (requireGroupedContext) {
          throw new RetikzPlotError(
            `plot: interval mark under the ${frame.type} coordinate system requires grouped band context for bounds.${role}.group`,
          );
        }
        return [center - scale.bandwidth / 2, center + scale.bandwidth / 2];
      }
      const index = subBandIndexOf(bandCtx, row);
      const start = center - bandCtx.bandwidth / 2 + index * bandCtx.subWidth;
      return [start, start + bandCtx.subWidth];
    }

    return [center - scale.bandwidth / 2, center + scale.bandwidth / 2];
  }

  const base = scale.coordinate(0);
  const value = mappedRoleValue(mark, role, row, scale);
  return Number.isFinite(base) && Number.isFinite(value) ? [base, value] : null;
};

/**
 * 将单个数据行解析为二维笛卡尔或极坐标系下的正交单元
 * @description 任一角色映射非有限，或极坐标下角度/半径跨度小于 `DEFAULT_EPSILON` 时返回 `null`
 * @param mark 区间图元声明
 * @param row 当前数据行；独立实例为 `undefined`
 * @param frame 二维笛卡尔或极坐标运行时帧
 * @param ctx 区间图元摆放上下文
 * @returns 正交单元描述；无法生成有效单元时返回 `null`
 */
export const intervalCell = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CartesianCoordinateFrame | PolarCoordinateFrame,
  ctx: IntervalContext,
): CoordinateCell | null => {
  const primary = resolveRoleOutputInterval('x', frame.primary, mark, row, { frame, ctx });
  if (primary === null) return null;

  const secondary = resolveRoleOutputInterval('y', frame.secondary, mark, row, { frame, ctx });
  if (secondary === null) return null;
  if (frame.type === BuiltinPlotCoordinate.Polar2D) {
    if (Math.abs(primary[1] - primary[0]) < DEFAULT_EPSILON) return null;
    if (Math.abs(secondary[1] - secondary[0]) < DEFAULT_EPSILON) return null;
  }

  return { intervals: { x: primary, y: secondary } };
};

/** 带 projectCell 的通用坐标帧：按 frame.roles 和各 role scale 构造正交 cell */
const genericIntervalCell = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx?: IntervalContext,
): CoordinateCell | null => {
  const intervals: CoordinateCell['intervals'] = {};

  for (const role of frame.roles) {
    const scale = frame.roleScales?.[role];
    if (!scale) {
      throw new RetikzPlotError(
        `plot: interval mark under the ${frame.type} coordinate system requires roleScales.${role} to build cells`,
      );
    }

    const interval = resolveRoleOutputInterval(role, scale, mark, row, {
      frame,
      ctx,
      requireGroupedContext: true,
    });
    if (interval === null) return null;
    intervals[role] = interval;
  }

  return { intervals };
};

/**
 * 按当前坐标帧为区间图元单行构造逻辑正交单元
 * @param mark 图元声明；非区间图元返回 `null`
 * @param row 当前数据行；独立实例为 `undefined`
 * @param frame 当前运行时坐标帧
 * @param ctx 区间图元摆放上下文
 * @returns 正交单元描述；非区间图元、坐标帧不支持单元投影或行无效时返回 `null`
 */
export const markCell = (
  mark: IRPlotMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx?: IntervalContext,
): CoordinateCell | null => {
  if (mark.type !== PlotMark.Interval) return null;
  if (isCartesianCoordinateFrame(frame) || isPolarCoordinateFrame(frame))
    return ctx ? intervalCell(mark, row, frame, ctx) : null;
  if (isGenericCoordinateFrame(frame) && hasProjectCell(frame)) return genericIntervalCell(mark, row, frame, ctx);

  return null;
};

/** interval cell 类 mark 某行的 series 值（写进 datum meta；series 字段拆分） */
const cellSeriesValue = (mark: IRPlotMark, row: DataRecord | undefined): unknown =>
  row !== undefined && mark.type === PlotMark.Interval && mark.encodings?.series !== undefined
    ? readFieldPath(row, mark.encodings.series)
    : undefined;

const assertIntervalPolarPropertiesSupported = (mark: IRPlotIntervalMark, frame: CoordinateFrame): void => {
  if (isPolarCoordinateFrame(frame)) return;
  if (mark.properties?.interpolation !== undefined) {
    throw new RetikzPlotError('plot: interval interpolation override is only supported under polar2D');
  }
  if (mark.encodings?.pull !== undefined || mark.properties?.pull !== undefined) {
    throw new RetikzPlotError('plot: interval pull is only supported for polar2D cell geometry');
  }
};

const readPolarCellPull = (mark: IRPlotIntervalMark, row: DataRecord | undefined): number => {
  const fallback = mark.properties?.pull ?? 0;
  const binding = mark.encodings?.pull;
  if (binding === undefined || row === undefined) return fallback;
  const value = readFieldPath(row, channelField(binding));
  return isFiniteNumber(value) && value >= 0 ? value : fallback;
};

/** 把 padAngle 应用到 cell 的角向输出区间，不修改原 cell */
const paddedPolarCell = (cell: CoordinateCell, mark: IRPlotIntervalMark): CoordinateCell => {
  const interval = cell.intervals.x;
  if (interval === undefined) return cell;

  const [startAngle, endAngle] = interval;
  const padAngle = mark.properties?.padAngle;
  if (padAngle === undefined) return cell;

  const sweep = endAngle - startAngle;
  const maxInset = Math.max(0, Math.abs(sweep) - 1e-6);
  const inset = Math.min(padAngle, maxInset);
  if (inset <= 0) return cell;

  const direction = sweep >= 0 ? 1 : -1;

  return {
    intervals: {
      ...cell.intervals,
      x: [startAngle + (direction * inset) / 2, endAngle - (direction * inset) / 2],
    },
  };
};

/**
 * 解析单行区间图元在当前坐标帧中投影得到的单元几何形态
 * @param mark 区间图元声明
 * @param row 当前数据行；独立实例为 `undefined`
 * @param frame 当前运行时坐标帧
 * @param ctx 区间图元摆放上下文
 * @param pull 可选的极坐标径向偏移覆盖值
 * @returns 投影后的单元几何形态；坐标帧不支持单元投影或行无效时返回 `null`
 * @throws {RetikzPlotError} 当非 `polar2D` 坐标系配置了 `interpolation` 或 `pull` 时抛出
 */
export const intervalCellGeometry = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx: IntervalContext | undefined,
  pull?: number,
): CellGeometry | null => {
  if (!hasProjectCell(frame)) return null;
  assertIntervalPolarPropertiesSupported(mark, frame);

  const cell = markCell(mark, row, frame, ctx);
  if (!cell) return null;
  if (isPolarCoordinateFrame(frame)) {
    return frame.projectCell(paddedPolarCell(cell, mark), {
      connection: mark.properties?.connection,
      interpolation: mark.properties?.interpolation ?? frame.interpolation,
      pull: pull ?? readPolarCellPull(mark, row),
    });
  }

  return frame.projectCell(cell, { connection: mark.properties?.connection });
};

const moveSectorCornerRadiusToShapeParams = (node: IRNode): void => {
  const cornerRadius = node.cornerRadius;
  const shape = node.shape;
  if (cornerRadius === undefined || typeof shape !== 'object' || shape.type !== 'sector') return;

  node.shape = {
    ...shape,
    params: {
      ...(shape.params ?? {}),
      cornerRadius,
    },
  };
  delete node.cornerRadius;
};

/** 经 frame.projectCell 将区间实例下沉为按几何类型装配样式的 Core 节点层；无可绘制图元时返回 null */
const lowerCells = (
  mark: IRPlotIntervalMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  markContext: MarkLoweringContext | undefined,
): IRScope | null => {
  if (hasProjectCell(frame)) assertIntervalPolarPropertiesSupported(mark, frame);
  assertFixedRolesMapped(mark, frame);
  const intervalContext = buildIntervalContext(mark, frame, instances.kind === 'rows' ? instances.rows : []);
  const colorOf = channelValueOf<string>(channels, 'color');
  const defaultColor = channelDefaultOf<string>(channels, 'color');
  const labelOf = channelValueOf<IRNodeLabel['text']>(channels, 'label');
  const placed: Array<{ color: string | undefined; node: IRNode }> = [];
  const fillOf =
    mark.encodings?.fill !== undefined && !colorOf ? channelValueOf<IRPaintValue>(channels, 'fill') : undefined;
  const strokeOf = mark.encodings?.stroke !== undefined ? channelValueOf<IRPaintValue>(channels, 'stroke') : undefined;
  const pullOf = mark.encodings?.pull !== undefined ? channelValueOf<number>(channels, 'pull') : undefined;
  const pullFallback = mark.properties?.pull ?? 0;
  const diagnostics = markContext?.diagnostics;
  const rowOffset = markContext?.rowIndexOffset ?? 0;
  let kind: CellGeometry['kind'] | undefined;

  for (const instance of markInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;

    const lowerRow = (): void => {
      const pullOverride = row === undefined || pullOf === undefined ? undefined : (pullOf(row) ?? pullFallback);
      const geometry = intervalCellGeometry(mark, row, frame, intervalContext, pullOverride);
      if (!geometry) {
        if (row !== undefined) {
          if (diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
            diagnostics.report({
              code: PlotWarningCode.SkippedPositionDatum,
              channel: 'position',
              row,
              rowIndex: occurrenceIndex,
              message: 'Interval position or bound field value is missing or unmappable; datum skipped',
            });
          }
        }
        return;
      }
      if (!isRenderableCellGeometry(geometry)) return;

      kind = geometry.kind;
      const cellNode = cellGeometryNode(geometry);
      if (cellNode === null) return;

      const fill = row === undefined ? undefined : fillOf?.(row);
      if (fill !== undefined) cellNode.style = { ...cellNode.style, fill };
      const stroke = row === undefined ? undefined : strokeOf?.(row);
      if (stroke !== undefined) cellNode.style = { ...cellNode.style, stroke };
      if (row !== undefined) applyNodeChannelDeliveries(cellNode, mark, row, channels, 'cell');
      else applyStaticNodeProperties(cellNode, mark, 'cell');
      moveSectorCornerRadiusToShapeParams(cellNode);
      const fixedLabels = row === undefined ? buildNodeMarkLabels(mark.properties?.label) : undefined;
      const node =
        row === undefined || transformedIndex === undefined
          ? attachMarkAnchor(
              { ...cellNode, ...(fixedLabels === undefined ? {} : { label: fixedLabels }) },
              mark,
              instance,
              markContext,
            )
          : attachDatumLabel(
              attachMarkAnchor(
                decorateDatum(
                  cellNode,
                  { row, transformedIndex, markType: mark.type, seriesValue: cellSeriesValue(mark, row) },
                  markContext?.provenance,
                ),
                mark,
                instance,
                markContext,
              ),
              mark,
              row,
              labelOf,
              channels,
            );
      placed.push({ color: row === undefined ? undefined : colorOf?.(row), node });
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, lowerRow);
    } else {
      lowerRow();
    }
  }

  const defaultFill = channelDefaultOf<IRPaintValue>(channels, 'fill') ?? defaultColor ?? undefined;
  const defaultStroke = channelDefaultOf<IRPaintValue>(channels, 'stroke');

  return placed.length === 0 || kind === undefined
    ? null
    : cellLayer(placed, kind, mark, { colorOf, defaultFill, defaultStroke });
};

/** 将区间图元下沉为 Core IR 图层 Scope；非区间图元或无可绘制图元时返回 null，坐标帧缺少 projectCell 时抛出错误 */
export const lowerIntervalLayer = (
  mark: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx: MarkLoweringContext | undefined,
): IRChild | null => {
  if (mark.type !== PlotMark.Interval) return null;

  // interval 需要坐标帧提供 cell 几何投影；内置和自定义帧都走同一 projectCell 契约
  if (!hasProjectCell(frame)) {
    throw new RetikzPlotError(failLoudMessage(mark.type, frame.type));
  }

  const layer = lowerCells(mark, instances, frame, channels, ctx);

  return layer === null ? null : attachMarkLayer(layer, mark, ctx);
};

/** 收集 interval mark 独有字段：series、pull、分组/显式 bounds，以及被显式 bounds 覆盖但用于居中刻度标签的 position 字段 */
const collectIntervalChannelFields = (mark: IRPlotIntervalMark, fields: PlotFieldCollector): void => {
  fields.addField(mark.encodings?.series);
  fields.addChannel(mark.encodings?.pull);
  for (const input of Object.values(mark.encodings?.position ?? {})) fields.addField(positionField(input));
  const bounds = mark.encodings?.bounds;
  if (bounds !== undefined) {
    for (const role of ['x', 'y'] as const) {
      const bound = bounds[role];
      if (bound === undefined) continue;
      if ('group' in bound) fields.addField(bound.group);
      else fields.addFields(positionField(bound.from), positionField(bound.to));
    }
  }
};

/** 内置 interval mark definition */
export const intervalMarkDefinition: MarkDefinition<IRPlotIntervalMark> = {
  schema: IntervalMarkSchema,
  labelHost: 'node',
  channelKinds: nodeChannelKinds,
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectCommonEncodingFields(mark, fields);
    collectNodeChannelFields(mark, fields);
    collectIntervalChannelFields(mark, fields);
  },
  buildCell: (mark, instance, frame, ctx) =>
    markCell(mark, instance.kind === 'row' ? instance.row : undefined, frame, ctx),
  lower: lowerIntervalLayer,
};
