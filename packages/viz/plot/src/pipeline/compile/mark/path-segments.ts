import type { DataRecord } from '@retikz/data';
import { compareRowsByFieldPath, readFieldPath } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { Position, StepCurveInterpolation } from '@retikz/math';
import { DEFAULT_EPSILON, isFinitePoint, point } from '@retikz/math';

import type { CoordinateFrame } from '../../../contract';
import { coordinateRoleNames } from '../../../contract';
import {
  appendReturnPathCommands,
  canProjectPolyline,
  hasDrawablePathCommands,
  materializeOpenPathCommands,
  projectCoordinatePolyline,
  reversePathCommands,
} from '../../../geometry';
import { getPositionForRole, mapMarkRoles, mapRoleValue, readRoleValue } from '../../../providers';
import type { CanonicalPathClosure } from '../../../resolve';
import { projectRoleAnchor, resolveDefaultPathBaseline } from '../../../resolve';
import type { IRPlotPathMark } from '../../../schemas';
import { PathClosureKind, PathCurve, ProjectionMode } from '../../../schemas';
import { expandStepVertices2D, pointsToCompiledPathCurve } from './path-curve';
import type { CompiledPathCurve, CompiledPathSegment } from './types';

/** 携带面板局部行索引与稳定 0-based 展平行出现位置的数据行包装（避免重复行对象引用导致代表行诊断或部分发射过滤丢失） */
export type IndexedPathRow = Readonly<{
  row: DataRecord;
  panelRowIndex: number;
  occurrenceIndex: number;
}>;

/** 路径单段有序数据行 */
export type PathRowSegment = Array<IndexedPathRow>;

/** 折线分段参数 */
export type PathLineSegmentationOptions = Readonly<{
  /** 是否闭合回连首点 */
  closed: boolean;
  /** 坐标系线段 / 折线投影覆写选项 */
  projectionOptions?: JsonObject;
  /** 单行投影失败回调 */
  onSkippedRow?: (entry: IndexedPathRow) => void;
}>;

/** 闭合区域分段参数 */
export type PathClosureSegmentationOptions = Readonly<{
  /** 规范化路径闭合策略 */
  closure: CanonicalPathClosure;
  /** 是否闭合首尾 */
  closed: boolean;
  /** 坐标系线段 / 折线投影覆写选项 */
  projectionOptions?: JsonObject;
  /** 单行投影失败回调 */
  onSkippedRow?: (entry: IndexedPathRow) => void;
}>;

const isStepCurve = (curve: PathCurve): curve is StepCurveInterpolation =>
  curve === PathCurve.Step || curve === PathCurve.StepBefore || curve === PathCurve.StepAfter;

const canProjectTopPoint = (mark: IRPlotPathMark, row: DataRecord, frame: CoordinateFrame): boolean =>
  projectRoleAnchor(mark, row, frame) !== null;

/** 将单行映射为任意维度角色向量并仅将次角色 `y` 替换为基线值 */
const mapBaselineRoles = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: unknown,
): Array<number> | null => {
  const roles = coordinateRoleNames(frame.roles);
  if (roles.length < 2) return null;
  const mapped = new Array<number>(roles.length);
  for (let index = 0; index < roles.length; index += 1) {
    const role = roles[index];
    const scale = frame.roles[role]?.scale;
    if (scale === undefined) return null;
    const value = index === 1 ? scale.map(baseline) : mapRoleValue(mark, role, row, scale);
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
  const mapped = mapBaselineRoles(mark, row, frame, baseline);
  return mapped === null ? null : frame.projectPoint(mapped);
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
  entries: Array<IndexedPathRow>,
  projectable: (row: DataRecord) => boolean,
  connectNulls: boolean,
  onSkippedRow?: (entry: IndexedPathRow) => void,
): Array<PathRowSegment> => {
  if (connectNulls) {
    const segment: PathRowSegment = [];
    for (const entry of entries) {
      if (projectable(entry.row)) segment.push(entry);
      else onSkippedRow?.(entry);
    }
    return segment.length > 0 ? [segment] : [];
  }

  const segments: Array<PathRowSegment> = [];
  let current: PathRowSegment = [];

  for (const entry of entries) {
    if (projectable(entry.row)) {
      current.push(entry);
    } else {
      onSkippedRow?.(entry);
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    }
  }

  if (current.length > 0) segments.push(current);

  return segments;
};

const extractMappedVertices = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
): Array<ReadonlyArray<number>> => {
  const mapRoles = frame.mapRoles;
  const roles = coordinateRoleNames(frame.roles);
  const roleCount = roles.length;
  const hasFixedFraction = roles.some(role => {
    const binding = getPositionForRole(mark, role);
    return binding !== undefined && 'fraction' in binding;
  });
  let rawValues = new Array<unknown>(roleCount);
  const mappedVertices: Array<ReadonlyArray<number>> = [];

  for (const row of ordered) {
    for (let index = 0; index < roleCount; index += 1) {
      rawValues[index] = readRoleValue(mark, roles[index], row);
    }
    const mapped = hasFixedFraction ? mapMarkRoles(mark, rawValues, frame) : mapRoles(rawValues);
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
const findCollapsedScreenPoint = (
  frame: Pick<CoordinateFrame, 'projectPoint'>,
  vertices: ReadonlyArray<ReadonlyArray<number>>,
): Position | null => {
  if (vertices.length === 0) return null;
  let anchor: Position | null = null;
  for (const vertex of vertices) {
    const projected = frame.projectPoint(vertex);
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

/** 判断当前坐标帧、生效曲线与投影模式是否走统一坐标折线投影（消费 `properties.projectionOptions`） */
export const canUseCoordinatePolyline = (
  frame: CoordinateFrame,
  curve: PathCurve,
  projection?: ProjectionMode,
): boolean => {
  if (projection === ProjectionMode.Screen) return false;
  if (!canProjectPolyline(frame)) return false;
  if (curve === PathCurve.Linear) return true;
  return isStepCurve(curve) && coordinateRoleNames(frame.roles).length === 2;
};

/** 统一将一段有序行投影为纯领域 `CompiledPathCurve`（线性与二维阶梯默认经 `projectCoordinatePolyline` 投影；`projection: 'screen'` 或屏幕样条基于投影数据顶点在屏幕空间构造） */
export const buildPathCurve = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  closed: boolean,
  projectionOptions?: JsonObject,
): CompiledPathCurve | null => {
  const curve = mark.properties?.curve ?? PathCurve.Linear;
  if (canUseCoordinatePolyline(frame, curve, mark.properties?.projection)) {
    const mapped = extractMappedVertices(mark, ordered, frame);
    if (mapped.length < 2) return null;
    const vertices = isStepCurve(curve) ? expandStepVertices2D(mapped, curve, closed) : mapped;
    const commands = projectCoordinatePolyline(frame, vertices, {
      closed,
      ...(projectionOptions === undefined ? {} : { params: projectionOptions }),
    });
    return commands === null || !hasDrawablePathCommands(commands) ? null : { kind: 'commands', commands };
  }

  return pointsToCompiledPathCurve(projectDataVertices(mark, ordered, frame), closed, curve);
};

/** 将有序行段与已投影曲线封装为标准 `CompiledPathSegment`（可复用外部已提取的 `rows` 避免重复映射） */
export const buildPathSegment = (
  segmentEntries: PathRowSegment,
  curve: CompiledPathCurve,
  options?: Readonly<{ rows?: Array<DataRecord>; bridgesNulls?: boolean }>,
): CompiledPathSegment => {
  const representativeRowIndex = segmentEntries.at(0)?.occurrenceIndex;
  return {
    rows: options?.rows ?? segmentEntries.map(entry => entry.row),
    rowIndices: segmentEntries.map(entry => entry.panelRowIndex),
    ...(representativeRowIndex === undefined ? {} : { representativeRowIndex }),
    curve,
    ...(options?.bridgesNulls === true ? { bridgesNulls: true } : {}),
  };
};

const buildClosureCurveSegment = (
  mark: IRPlotPathMark,
  segmentEntries: PathRowSegment,
  frame: CoordinateFrame,
  {
    closure,
    closed,
    projectionOptions,
  }: Pick<PathClosureSegmentationOptions, 'closure' | 'closed' | 'projectionOptions'>,
): CompiledPathSegment | null => {
  const segmentRows = segmentEntries.map(entry => entry.row);
  if (closure.kind === PathClosureKind.Cycle) {
    const curve = buildPathCurve(mark, segmentRows, frame, true, projectionOptions);
    return curve === null ? null : buildPathSegment(segmentEntries, curve, { rows: segmentRows });
  }

  const curve = mark.properties?.curve ?? PathCurve.Linear;
  const baselineOf = baselineResolverOf(frame, closure);

  if (canUseCoordinatePolyline(frame, curve, mark.properties?.projection)) {
    const topMapped = extractMappedVertices(mark, segmentRows, frame);
    const bottomForwardMapped = extractMappedBaselineVertices(mark, segmentRows, frame, baselineOf);
    if (topMapped.length < 2 || bottomForwardMapped.length < 2) return null;

    const polylineOptions = {
      closed,
      ...(projectionOptions === undefined ? {} : { params: projectionOptions }),
    };
    const topVertices = isStepCurve(curve) ? expandStepVertices2D(topMapped, curve, closed) : topMapped;
    const bottomVertices = isStepCurve(curve)
      ? expandStepVertices2D(bottomForwardMapped, curve, closed)
      : bottomForwardMapped;

    const topCommands = projectCoordinatePolyline(frame, topVertices, polylineOptions);
    if (topCommands === null) return null;
    const topOpenCommands = materializeOpenPathCommands(topCommands);
    if (topOpenCommands === null) return null;

    const bottomForwardCommands = projectCoordinatePolyline(frame, bottomVertices, polylineOptions);
    if (bottomForwardCommands === null) {
      const collapsedPoint = findCollapsedScreenPoint(frame, bottomVertices);
      if (collapsedPoint === null) return null;
      return buildPathSegment(
        segmentEntries,
        {
          kind: 'commands',
          commands: [...topOpenCommands, { kind: 'line', to: collapsedPoint }, { kind: 'close' }],
          standaloneFullArc: false,
        },
        { rows: segmentRows },
      );
    }

    const bottomReversedCommands = reversePathCommands(bottomForwardCommands);
    if (bottomReversedCommands === null) return null;

    const combined = appendReturnPathCommands(topOpenCommands, bottomReversedCommands);
    return combined === null || !hasDrawablePathCommands(combined)
      ? null
      : buildPathSegment(
          segmentEntries,
          { kind: 'commands', commands: combined, standaloneFullArc: false },
          { rows: segmentRows },
        );
  }

  const top = projectDataVertices(mark, segmentRows, frame);
  const bottom = segmentRows
    .map(row => projectBaselinePoint(mark, row, frame, baselineOf(row)))
    .filter((candidate): candidate is Position => candidate !== null)
    .reverse();
  if (top.length < 2 || bottom.length < 2) return null;

  const topLoop = closed ? [...top, top[0]] : top;
  const bottomLoop = closed ? [bottom[bottom.length - 1], ...bottom] : bottom;
  const topCurve = pointsToCompiledPathCurve(topLoop, false, curve);
  const bottomCurve = pointsToCompiledPathCurve(bottomLoop, false, curve);
  if (topCurve === null || bottomCurve === null) return null;

  if (topCurve.kind === 'commands' && bottomCurve.kind === 'commands') {
    const combined = appendReturnPathCommands(topCurve.commands, bottomCurve.commands);
    return combined === null || !hasDrawablePathCommands(combined)
      ? null
      : buildPathSegment(
          segmentEntries,
          { kind: 'commands', commands: combined, standaloneFullArc: false },
          { rows: segmentRows },
        );
  }

  if (topCurve.kind === 'smooth' && bottomCurve.kind === 'smooth') {
    return buildPathSegment(
      segmentEntries,
      { kind: 'smoothClosure', top: topCurve, bottom: bottomCurve },
      { rows: segmentRows },
    );
  }

  return null;
};

const orderRows = (entries: Array<IndexedPathRow>, order: string | undefined): Array<IndexedPathRow> =>
  order ? [...entries].sort((a, b) => compareRowsByFieldPath(a.row, b.row, order)) : entries;

/** 按可投影性与缺值策略将有序行拆分为连续路径行段 */
export const buildPathRowSegments = (
  mark: IRPlotPathMark,
  entries: Array<IndexedPathRow>,
  frame: CoordinateFrame,
  closure: CanonicalPathClosure | undefined,
  onSkippedRow?: (entry: IndexedPathRow) => void,
): Array<PathRowSegment> => {
  const ordered = orderRows(entries, mark.encodings.order);
  const connectNulls = mark.properties?.connectNulls !== undefined && mark.properties.connectNulls !== false;
  const resolvedBaseline =
    closure?.kind === PathClosureKind.Baseline ? (closure.baseline ?? resolveDefaultPathBaseline(frame)) : undefined;
  const projectable = (row: DataRecord): boolean =>
    closure === undefined
      ? canProjectTopPoint(mark, row, frame)
      : canProjectClosurePoint(mark, row, frame, closure, resolvedBaseline);

  return splitRowsByProjectability(ordered, projectable, connectNulls, onSkippedRow);
};

/** 构建非闭合或仅轮廓闭合折线的纯领域曲线分段列表 */
export const buildLineCurveSegments = (
  mark: IRPlotPathMark,
  entries: Array<IndexedPathRow>,
  frame: CoordinateFrame,
  { closed, projectionOptions, onSkippedRow }: PathLineSegmentationOptions,
): Array<CompiledPathSegment> => {
  const connectNulls = mark.properties?.connectNulls !== undefined && mark.properties.connectNulls !== false;
  if (!closed && connectNulls) {
    const runs = splitRowsByProjectability(
      orderRows(entries, mark.encodings.order),
      row => canProjectTopPoint(mark, row, frame),
      false,
      onSkippedRow,
    );
    const segments: Array<CompiledPathSegment> = [];

    for (const [index, run] of runs.entries()) {
      if (index > 0) {
        const previous = runs[index - 1];
        const bridgeEntries = [previous[previous.length - 1], run[0]];
        const bridgeRows = bridgeEntries.map(entry => entry.row);
        const curve = buildPathCurve(mark, bridgeRows, frame, false, projectionOptions);
        if (curve !== null)
          segments.push(buildPathSegment(bridgeEntries, curve, { rows: bridgeRows, bridgesNulls: true }));
      }

      const runRows = run.map(entry => entry.row);
      const curve = buildPathCurve(mark, runRows, frame, false, projectionOptions);
      if (curve !== null) segments.push(buildPathSegment(run, curve, { rows: runRows }));
    }

    return segments;
  }

  return buildPathRowSegments(mark, entries, frame, undefined, onSkippedRow).flatMap(segmentEntries => {
    const segmentRows = segmentEntries.map(entry => entry.row);
    const curve = buildPathCurve(mark, segmentRows, frame, closed, projectionOptions);
    return curve === null ? [] : [buildPathSegment(segmentEntries, curve, { rows: segmentRows })];
  });
};

/** 构建基线闭合、堆叠闭合或循环闭合区域的纯领域曲线分段列表 */
export const buildClosureCurveSegments = (
  mark: IRPlotPathMark,
  entries: Array<IndexedPathRow>,
  frame: CoordinateFrame,
  { closure, closed, projectionOptions, onSkippedRow }: PathClosureSegmentationOptions,
): Array<CompiledPathSegment> =>
  buildPathRowSegments(mark, entries, frame, closure, onSkippedRow).flatMap(segmentEntries => {
    const segment = buildClosureCurveSegment(mark, segmentEntries, frame, { closure, closed, projectionOptions });
    return segment === null ? [] : [segment];
  });
