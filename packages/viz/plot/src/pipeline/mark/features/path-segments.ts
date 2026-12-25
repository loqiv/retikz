import type { IRPath, IRStep } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { compareRowsByFieldPath, readFieldPath } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { Position } from '@retikz/math';
import { DEFAULT_EPSILON, isFinitePoint, point } from '@retikz/math';

import type { CoordinateFrame } from '../../../contract';
import { getPositionForRole } from '../../../contract';
import { canProjectPolyline, projectCoordinatePolyline } from '../../../geometry';
import { mapMarkRoles, mapRoleValue, projectRoleAnchor, readRoleValue } from '../../../providers';
import type { CanonicalPathClosure } from '../../../resolve';
import type { IRPlotPathMark } from '../../../schemas';
import { DEFAULT_CONNECT_NULLS_DASH_PATTERN, PathClosureKind, PathCurve } from '../../../schemas';
import {
  appendReturnPathSteps,
  materializeOpenPathCommands,
  pathCommandsToSteps,
  reversePathCommands,
} from '../../path-commands';
import { expandStepVertices2D, pointsToCurveSteps } from './path-curve';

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

const isStepCurve = (curve: PathCurve): boolean =>
  curve === PathCurve.Step || curve === PathCurve.StepBefore || curve === PathCurve.StepAfter;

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

/** 将单行映射为任意维度角色向量并仅将次角色 `roles[1]` 替换为基线值 */
const mapBaselineRoles = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: unknown,
): Array<number> | null => {
  if (frame.roles.length < 2) return null;
  const roleScales = frame.roleScales;
  const mapped = new Array<number>(frame.roles.length);
  for (let index = 0; index < frame.roles.length; index += 1) {
    const role = frame.roles[index];
    const scale = roleScales?.[role];
    if (scale === undefined) return null;
    const value = index === 1 ? scale.coordinate(baseline) : mapRoleValue(mark, role, row, scale);
    if (!Number.isFinite(value)) return null;
    mapped[index] = value;
  }
  return mapped;
};

/** 闭合基线仅替换次角色 `roles[1]`，保留其余全部角色映射 */
const projectBaselinePoint = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: unknown,
): Position | null => {
  if (frame.projectMappedRoles === undefined) return null;
  const mapped = mapBaselineRoles(mark, row, frame, baseline);
  return mapped === null ? null : frame.projectMappedRoles(mapped);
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

const hasFixedEdgeBinding = (mark: IRPlotPathMark, frame: CoordinateFrame): boolean => {
  for (const role of frame.roles) {
    const binding = getPositionForRole(mark, role);
    if (binding !== undefined && 'edge' in binding) return true;
  }
  return false;
};

const extractMappedVertices = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
): Array<ReadonlyArray<number>> => {
  const mapRoles = frame.mapRoles;
  if (mapRoles === undefined) return [];
  const roles = frame.roles;
  const roleCount = roles.length;
  const hasFixedEdge = hasFixedEdgeBinding(mark, frame);
  let rawValues = new Array<unknown>(roleCount);
  const mappedVertices: Array<ReadonlyArray<number>> = [];

  for (const row of ordered) {
    for (let index = 0; index < roleCount; index += 1) {
      rawValues[index] = readRoleValue(mark, roles[index], row);
    }
    const mapped = hasFixedEdge ? mapMarkRoles(mark, rawValues, frame) : mapRoles(rawValues);
    if (mapped !== null) {
      mappedVertices.push(mapped);
      if (mapped === (rawValues as ReadonlyArray<unknown>)) {
        rawValues = new Array<unknown>(roleCount);
      }
    }
  }
  return mappedVertices;
};

const extractMappedBaselineVertices = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  baselineOf: (row: DataRecord) => unknown,
): Array<ReadonlyArray<number>> => {
  const vertices: Array<ReadonlyArray<number>> = [];
  for (const row of ordered) {
    const mapped = mapBaselineRoles(mark, row, frame, baselineOf(row));
    if (mapped !== null) vertices.push(mapped);
  }
  return vertices;
};

/** 若所有映射顶点均投影到同一有限屏幕重合点（如极坐标 `r = 0` 圆心），返回该点以供面积底边回连 */
const resolveCollapsedScreenPoint = (
  frame: CoordinateFrame,
  vertices: ReadonlyArray<ReadonlyArray<number>>,
): Position | null => {
  const projectMappedRoles = frame.projectMappedRoles;
  if (projectMappedRoles === undefined || vertices.length === 0) return null;
  let anchor: Position | null = null;
  for (const vertex of vertices) {
    const projected = projectMappedRoles(vertex);
    if (!isFinitePoint(projected)) return null;
    if (anchor === null) {
      anchor = [projected[0], projected[1]];
    } else if (point.distance(anchor, projected) > DEFAULT_EPSILON) {
      return null;
    }
  }
  return anchor;
};

const projectDataVertices = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
): Array<Position> =>
  ordered
    .map(row => projectRoleAnchor(mark, row, frame))
    .filter((candidate): candidate is Position => candidate !== null);

const baselineResolverOf = (
  frame: CoordinateFrame,
  closure: Exclude<CanonicalPathClosure, { kind: typeof PathClosureKind.Cycle }>,
): ((row: DataRecord) => unknown) => {
  if (closure.kind === PathClosureKind.Baseline) {
    const constantBaseline = closure.baseline ?? resolveDefaultPathBaseline(frame);
    return () => constantBaseline;
  }
  return row => readFieldPath(row, closure.baselineField);
};

/** 解析当前坐标帧下生效的曲线类型；坐标系不支持轴单调曲线时回落为 `linear` */
export const resolvePathCurve = (curve: PathCurve | undefined, frame: CoordinateFrame): PathCurve => {
  if (frame.supportsAxisMonotoneCurve === false && (curve === PathCurve.MonotoneX || curve === PathCurve.MonotoneY)) {
    return PathCurve.Linear;
  }

  return curve ?? PathCurve.Linear;
};

/** 判断当前坐标帧与生效曲线是否走统一坐标折线投影（消费 `properties.projection`） */
export const canUseCoordinatePolyline = (frame: CoordinateFrame, curve: PathCurve): boolean => {
  if (frame.mapRoles === undefined || !canProjectPolyline(frame)) return false;
  if (curve === PathCurve.Linear) return true;
  return isStepCurve(curve) && frame.roles.length === 2;
};

/** 统一将一段有序行投影为 Core Path 步骤序列（线性与二维阶梯经 `projectCoordinatePolyline` 投影，屏幕样条基于投影数据顶点插值） */
export const buildPathSteps = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  closed: boolean,
  projection?: JsonObject,
): Array<IRStep> | null => {
  const curve = resolvePathCurve(mark.properties?.curve, frame);
  if (canUseCoordinatePolyline(frame, curve)) {
    const mapped = extractMappedVertices(mark, ordered, frame);
    if (mapped.length < 2) return null;
    const vertices = isStepCurve(curve) ? expandStepVertices2D(mapped, curve, closed) : mapped;
    const commands = projectCoordinatePolyline(frame, vertices, {
      closed,
      ...(projection === undefined ? {} : { params: projection }),
    });
    return commands === null ? null : pathCommandsToSteps(commands);
  }

  return pointsToCurveSteps(projectDataVertices(mark, ordered, frame), closed, curve);
};

const buildClosureStepSegment = (
  mark: IRPlotPathMark,
  segmentRows: PathRowSegment,
  frame: CoordinateFrame,
  { closure, closed, projection }: Pick<PathClosureSegmentationOptions, 'closure' | 'closed' | 'projection'>,
): PathStepSegment | null => {
  if (closure.kind === PathClosureKind.Cycle) {
    const steps = buildPathSteps(mark, segmentRows, frame, true, projection);
    return steps === null ? null : { rows: segmentRows, steps };
  }

  const curve = resolvePathCurve(mark.properties?.curve, frame);
  const baselineOf = baselineResolverOf(frame, closure);

  if (canUseCoordinatePolyline(frame, curve)) {
    const topMapped = extractMappedVertices(mark, segmentRows, frame);
    const bottomForwardMapped = extractMappedBaselineVertices(mark, segmentRows, frame, baselineOf);
    if (topMapped.length < 2 || bottomForwardMapped.length < 2) return null;

    const polylineOptions = {
      closed,
      ...(projection === undefined ? {} : { params: projection }),
    };
    const topVertices = isStepCurve(curve) ? expandStepVertices2D(topMapped, curve, closed) : topMapped;
    const bottomVertices = isStepCurve(curve)
      ? expandStepVertices2D(bottomForwardMapped, curve, closed)
      : bottomForwardMapped;

    const topCommands = projectCoordinatePolyline(frame, topVertices, polylineOptions);
    if (topCommands === null) return null;
    const topOpenCommands = materializeOpenPathCommands(topCommands);
    if (topOpenCommands === null) return null;
    const topSteps = pathCommandsToSteps(topOpenCommands, { standaloneFullArc: false });
    if (topSteps === null) return null;

    const bottomForwardCommands = projectCoordinatePolyline(frame, bottomVertices, polylineOptions);
    if (bottomForwardCommands === null) {
      const collapsedPoint = resolveCollapsedScreenPoint(frame, bottomVertices);
      if (collapsedPoint === null) return null;
      return {
        rows: segmentRows,
        steps: [...topSteps, { type: 'step', kind: 'line', to: collapsedPoint }, { type: 'step', kind: 'cycle' }],
      };
    }

    const bottomReversedCommands = reversePathCommands(bottomForwardCommands);
    if (bottomReversedCommands === null) return null;
    const bottomSteps = pathCommandsToSteps(bottomReversedCommands, { standaloneFullArc: false });
    if (bottomSteps === null) return null;

    const combined = appendReturnPathSteps(topSteps, bottomSteps);
    return combined === null ? null : { rows: segmentRows, steps: combined };
  }

  const top = projectDataVertices(mark, segmentRows, frame);
  const bottom = segmentRows
    .map(row => projectBaselinePoint(mark, row, frame, baselineOf(row)))
    .filter((candidate): candidate is Position => candidate !== null)
    .reverse();
  if (top.length < 2 || bottom.length < 2) return null;

  const topLoop = closed ? [...top, top[0]] : top;
  const bottomLoop = closed ? [bottom[bottom.length - 1], ...bottom] : bottom;
  const topSteps = pointsToCurveSteps(topLoop, false, curve);
  const bottomSteps = pointsToCurveSteps(bottomLoop, false, curve);
  if (!topSteps || !bottomSteps) return null;

  const combined = appendReturnPathSteps(topSteps, bottomSteps);
  return combined === null ? null : { rows: segmentRows, steps: combined };
};

const orderRows = (rows: Array<DataRecord>, order: string | undefined): Array<DataRecord> =>
  order ? [...rows].sort((a, b) => compareRowsByFieldPath(a, b, order)) : rows;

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
        const steps = buildPathSteps(mark, bridgeRows, frame, false, projection);
        if (steps !== null) segments.push({ rows: bridgeRows, steps, bridgesNulls: true });
      }

      const steps = buildPathSteps(mark, run, frame, false, projection);
      if (steps !== null) segments.push({ rows: run, steps });
    }

    return segments;
  }

  return buildPathRowSegments(mark, rows, frame, undefined, onSkippedRow).flatMap(segmentRows => {
    const steps = buildPathSteps(mark, segmentRows, frame, closed, projection);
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
