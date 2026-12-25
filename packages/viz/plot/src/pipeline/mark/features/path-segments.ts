import type { IRPath, IRStep } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { compareRowsByFieldPath, readFieldPath } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { Position } from '@retikz/math';

import type { CanonicalPathClosure, CoordinateFrame } from '../../../contract';
import { getPositionForRole } from '../../../contract';
import { mapMarkRoles, mapRoleValue, projectRoleAnchor, readRoleValue } from '../../../providers';
import type { IRPlotPathMark } from '../../../schemas';
import { DEFAULT_CONNECT_NULLS_DASH_PATTERN, PathClosureKind, PathCurve } from '../../../schemas';
import { pointsToCurveSteps } from './path-curve';

const ZERO_BASELINE = 0;

const DEFAULT_NULL_CONNECTION_STYLE = { dashPattern: [...DEFAULT_CONNECT_NULLS_DASH_PATTERN] };

/** 路径单段有序数据行 */
export type PathRowSegment = Array<DataRecord>;

/** 路径分段投影结果 */
export type PathStepSegment = {
  /** 本段对应的数据行 */
  rows: PathRowSegment;
  /** 本段生成的 Core Path 步骤序列 */
  steps: Array<IRStep>;
  /** 是否为跨缺值连接桥段 */
  bridgesNulls?: boolean;
};

/** 折线分段参数 */
export type PathLineSegmentationOptions = Readonly<{
  /** 是否闭合回连首点 */
  closed: boolean;
  /** 坐标系线段 / 折线投影覆盖参数 */
  projection?: JsonObject;
  /** 单行投影失败回调 */
  onSkippedRow?: (row: DataRecord) => void;
}>;

/** 闭合区域分段参数 */
export type PathClosureSegmentationOptions = Readonly<{
  /** 规范化路径闭合策略 */
  closure: CanonicalPathClosure;
  /** 是否闭合首尾 */
  closed: boolean;
  /** 坐标系线段 / 折线投影覆盖参数 */
  projection?: JsonObject;
  /** 单行投影失败回调 */
  onSkippedRow?: (row: DataRecord) => void;
}>;

const resolveDefaultPathBaseline = (frame: CoordinateFrame): number => {
  if (frame.roles.length < 2) return ZERO_BASELINE;
  const secondaryScale = frame.roleScales?.[frame.roles[1]];
  if (secondaryScale === undefined) return ZERO_BASELINE;

  const numericDomain = secondaryScale
    .domain()
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (numericDomain.length < 2) return ZERO_BASELINE;

  const min = Math.min(...numericDomain);
  const max = Math.max(...numericDomain);
  if (min <= ZERO_BASELINE && max >= ZERO_BASELINE) return ZERO_BASELINE;

  return Math.abs(min - ZERO_BASELINE) <= Math.abs(max - ZERO_BASELINE) ? min : max;
};

const canProjectTopPoint = (mark: IRPlotPathMark, row: DataRecord, frame: CoordinateFrame): boolean =>
  projectRoleAnchor(mark, row, frame) !== null;

/** 闭合基线仅替换次轴，主轴仍使用相同的字段或最终边缘映射 */
const projectBaselinePoint = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: unknown,
): Position | null => {
  if (frame.roles.length < 2) return null;
  const [primaryRole, secondaryRole] = frame.roles;
  const primaryScale = frame.roleScales?.[primaryRole];
  const secondaryScale = frame.roleScales?.[secondaryRole];
  if (primaryScale === undefined || secondaryScale === undefined || frame.projectMappedRoles === undefined) {
    return null;
  }
  const mapped = [mapRoleValue(mark, primaryRole, row, primaryScale), secondaryScale.coordinate(baseline)];
  return mapped.every(Number.isFinite) ? frame.projectMappedRoles(mapped) : null;
};

const canProjectClosurePoint = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  closure: CanonicalPathClosure,
  resolvedBaseline: number | undefined,
): boolean => {
  if (!canProjectTopPoint(mark, row, frame)) return false;

  switch (closure.kind) {
    case PathClosureKind.Baseline:
      return projectBaselinePoint(mark, row, frame, resolvedBaseline) !== null;
    case 'stack':
      return projectBaselinePoint(mark, row, frame, readFieldPath(row, closure.baselineField)) !== null;
    default:
      return true;
  }
};

const splitRowsByProjectability = (
  rows: Array<DataRecord>,
  projectable: (row: DataRecord) => boolean,
  connectNulls: boolean,
  onSkippedRow?: (row: DataRecord) => void,
): Array<PathRowSegment> => {
  if (connectNulls) {
    const segment: PathRowSegment = [];
    for (const row of rows) {
      if (projectable(row)) segment.push(row);
      else onSkippedRow?.(row);
    }
    return segment.length > 0 ? [segment] : [];
  }

  const segments: Array<PathRowSegment> = [];
  let current: PathRowSegment = [];

  for (const row of rows) {
    if (projectable(row)) {
      current.push(row);
    } else {
      onSkippedRow?.(row);
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    }
  }

  if (current.length > 0) segments.push(current);

  return segments;
};

const buildConstantBaselinePoints = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  baseline: number,
): Array<Position> =>
  ordered
    .map(row => projectBaselinePoint(mark, row, frame, baseline))
    .filter((point): point is Position => point !== null)
    .reverse();

const buildStackBaselinePoints = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  baselineField: string,
): Array<Position> =>
  ordered
    .map(row => projectBaselinePoint(mark, row, frame, readFieldPath(row, baselineField)))
    .filter((point): point is Position => point !== null)
    .reverse();

const buildClosureReturnPoints = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  closure: CanonicalPathClosure,
): Array<Position> => {
  switch (closure.kind) {
    case PathClosureKind.Baseline:
      return buildConstantBaselinePoints(mark, ordered, frame, closure.baseline ?? resolveDefaultPathBaseline(frame));
    case 'stack':
      return buildStackBaselinePoints(mark, ordered, frame, closure.baselineField);
    default:
      return [];
  }
};

const buildReturnCurveSteps = (points: ReadonlyArray<Position>, curve: PathCurve): Array<IRStep> | null => {
  const steps = pointsToCurveSteps(points, false, curve);
  if (steps === null) return null;

  const [, ...rest] = steps;

  return [{ type: 'step', kind: 'line', to: points[0] }, ...rest];
};

const buildClosureStepSegment = (
  mark: IRPlotPathMark,
  segmentRows: PathRowSegment,
  frame: CoordinateFrame,
  { closure, closed, projection }: Pick<PathClosureSegmentationOptions, 'closure' | 'closed' | 'projection'>,
): PathStepSegment | null => {
  if (closure.kind === PathClosureKind.Cycle) {
    const steps = pointsToCurveSteps(
      buildOutlinePoints(mark, segmentRows, frame, true, projection),
      true,
      resolvePathCurve(mark.properties?.curve, frame),
    );
    return steps === null ? null : { rows: segmentRows, steps };
  }

  const top = buildOutlinePoints(mark, segmentRows, frame, closed, projection);
  const bottom = buildClosureReturnPoints(mark, segmentRows, frame, closure);
  if (top.length < 2 || bottom.length < 2) return null;

  const topLoop = closed ? [...top, top[0]] : top;
  const bottomLoop = closed ? [bottom[bottom.length - 1], ...bottom] : bottom;
  const curve = resolvePathCurve(mark.properties?.curve, frame);
  const topSteps = pointsToCurveSteps(topLoop, false, curve);
  const bottomSteps = buildReturnCurveSteps(bottomLoop, curve);
  if (!topSteps || !bottomSteps) return null;

  return {
    rows: segmentRows,
    steps: [...topSteps, ...bottomSteps, { type: 'step', kind: 'cycle' }],
  };
};

/** 读取路径图元单行数据的 `[x, y]` 位置通道原始值 */
export const readRolePosition = (mark: IRPlotPathMark, row: DataRecord): [unknown, unknown] => [
  readRoleValue(mark, 'x', row),
  readRoleValue(mark, 'y', row),
];

/** 解析当前坐标帧下生效的曲线类型；坐标系不支持轴单调曲线时回落为 `linear` */
export const resolvePathCurve = (curve: PathCurve | undefined, frame: CoordinateFrame): PathCurve => {
  if (frame.supportsAxisMonotoneCurve === false && (curve === PathCurve.MonotoneX || curve === PathCurve.MonotoneY)) {
    return PathCurve.Linear;
  }

  return curve ?? PathCurve.Linear;
};

/** 按指定排序字段稳定排序数据行；未指定 `order` 时原样返回原数组 */
export const orderRows = (rows: Array<DataRecord>, order: string | undefined): Array<DataRecord> =>
  order ? [...rows].sort((a, b) => compareRowsByFieldPath(a, b, order)) : rows;

/** 将有序数据行投影为路径上沿的屏幕坐标点序列；坐标帧提供 `projectPolyline` 时由其处理段插值与闭合 */
export const buildOutlinePoints = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  closed: boolean,
  projection?: JsonObject,
): Array<Position> => {
  if (frame.projectPolyline !== undefined && frame.mapRoles !== undefined) {
    const roles = frame.roles;
    const roleCount = roles.length;
    let hasFixedEdge = false;
    for (let i = 0; i < roleCount; i += 1) {
      const binding = getPositionForRole(mark, roles[i]);
      if (binding !== undefined && 'edge' in binding) {
        hasFixedEdge = true;
        break;
      }
    }

    const rawValues = new Array<unknown>(roleCount);
    const mappedVertices: Array<ReadonlyArray<number>> = [];
    for (const row of ordered) {
      for (let i = 0; i < roleCount; i += 1) {
        rawValues[i] = readRoleValue(mark, roles[i], row);
      }
      const mapped = hasFixedEdge ? mapMarkRoles(mark, rawValues, frame) : frame.mapRoles(rawValues);
      if (mapped !== null) mappedVertices.push(mapped);
    }
    return frame.projectPolyline(mappedVertices, {
      closed,
      ...(projection === undefined ? {} : { params: projection }),
    });
  }

  return ordered.map(row => projectRoleAnchor(mark, row, frame)).filter((point): point is Position => point !== null);
};

/** 按可投影性与缺值策略将有序行拆分为连续路径行段 */
export const buildPathRowSegments = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  closure: CanonicalPathClosure | undefined,
  onSkippedRow?: (row: DataRecord) => void,
): Array<PathRowSegment> => {
  const ordered = orderRows(rows, mark.encodings.order);
  const connectNulls = mark.properties?.connectNulls !== undefined && mark.properties.connectNulls !== false;
  const resolvedBaseline =
    closure?.kind === PathClosureKind.Baseline ? (closure.baseline ?? resolveDefaultPathBaseline(frame)) : undefined;
  const projectable = (row: DataRecord): boolean =>
    closure === undefined
      ? canProjectTopPoint(mark, row, frame)
      : canProjectClosurePoint(mark, row, frame, closure, resolvedBaseline);

  return splitRowsByProjectability(ordered, projectable, connectNulls, onSkippedRow);
};

/** 构建非闭合或仅轮廓闭合折线的步骤分段列表 */
export const buildLineStepSegments = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  { closed, projection, onSkippedRow }: PathLineSegmentationOptions,
): Array<PathStepSegment> => {
  const connectNulls = mark.properties?.connectNulls !== undefined && mark.properties.connectNulls !== false;
  if (!closed && connectNulls) {
    const runs = splitRowsByProjectability(
      orderRows(rows, mark.encodings.order),
      row => canProjectTopPoint(mark, row, frame),
      false,
      onSkippedRow,
    );
    const segments: Array<PathStepSegment> = [];

    for (const [index, run] of runs.entries()) {
      if (index > 0) {
        const previous = runs[index - 1];
        const bridgeRows = [previous[previous.length - 1], run[0]];
        const steps = pointsToCurveSteps(
          buildOutlinePoints(mark, bridgeRows, frame, false, projection),
          false,
          resolvePathCurve(mark.properties?.curve, frame),
        );
        if (steps !== null) segments.push({ rows: bridgeRows, steps, bridgesNulls: true });
      }

      const steps = pointsToCurveSteps(
        buildOutlinePoints(mark, run, frame, false, projection),
        false,
        resolvePathCurve(mark.properties?.curve, frame),
      );
      if (steps !== null) segments.push({ rows: run, steps });
    }

    return segments;
  }

  return buildPathRowSegments(mark, rows, frame, undefined, onSkippedRow).flatMap(segmentRows => {
    const steps = pointsToCurveSteps(
      buildOutlinePoints(mark, segmentRows, frame, closed, projection),
      closed,
      resolvePathCurve(mark.properties?.curve, frame),
    );
    return steps === null ? [] : [{ rows: segmentRows, steps }];
  });
};

/** 构建基线闭合、堆叠闭合或循环闭合区域的步骤分段列表 */
export const buildClosureStepSegments = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  { closure, closed, projection, onSkippedRow }: PathClosureSegmentationOptions,
): Array<PathStepSegment> =>
  buildPathRowSegments(mark, rows, frame, closure, onSkippedRow).flatMap(segmentRows => {
    const segment = buildClosureStepSegment(mark, segmentRows, frame, { closure, closed, projection });
    return segment === null ? [] : [segment];
  });

/** 通道描边生效后，仅覆盖跨缺值连接段 */
export const applyNullConnectionStyle = (path: IRPath, segment: PathStepSegment, mark: IRPlotPathMark): IRPath => {
  if (!segment.bridgesNulls) return path;
  const connectNulls = mark.properties?.connectNulls;
  const overrides = typeof connectNulls === 'object' ? connectNulls : DEFAULT_NULL_CONNECTION_STYLE;
  return {
    ...path,
    style: mergeGraphicStyle(path.style, DEFAULT_NULL_CONNECTION_STYLE, overrides),
  };
};
