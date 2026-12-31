import type { DataRecord } from '@retikz/data';
import { compareRowsByFieldPath } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { Position, StepCurveInterpolation } from '@retikz/math';
import { DEFAULT_EPSILON, isFinitePoint } from '@retikz/math';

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
import { getPositionForRole, mapMarkRoles, mapPositionInput, mapRoleValue, readRoleValue } from '../../../providers';
import type { CanonicalPathBaseline } from '../../../resolve';
import { projectRoleAnchor } from '../../../resolve';
import type { IRPlotPathMark } from '../../../schemas';
import { PathCurve, ProjectionMode } from '../../../schemas';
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

/** 基线闭合区域分段参数 */
export type PathBaselineSegmentationOptions = Readonly<{
  /** 规范化路径下边界配置（目标角色与位置绑定） */
  baseline: CanonicalPathBaseline;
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

/** 将单行映射为任意维度角色向量并仅将目标基线角色替换为基线映射值 */
const mapBaselineRoles = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: CanonicalPathBaseline,
): Array<number> | null => {
  const roles = coordinateRoleNames(frame.roles);
  if (roles.length < 2) return null;
  const mapped = new Array<number>(roles.length);
  for (let index = 0; index < roles.length; index += 1) {
    const role = roles[index];
    const scale = frame.roles[role]?.scale;
    if (scale === undefined) return null;
    const value =
      role === baseline.role ? mapPositionInput(baseline.binding, scale, row) : mapRoleValue(mark, role, row, scale);
    if (!Number.isFinite(value)) return null;
    mapped[index] = value;
  }
  return mapped;
};

/** 闭合基线仅替换目标基线角色，保留其余全部角色映射 */
const projectBaselinePoint = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: CanonicalPathBaseline,
): Position | null => {
  const mapped = mapBaselineRoles(mark, row, frame, baseline);
  return mapped === null ? null : frame.projectPoint(mapped);
};

const canProjectBaselinePoint = (
  mark: IRPlotPathMark,
  row: DataRecord,
  frame: CoordinateFrame,
  baseline: CanonicalPathBaseline,
): boolean => canProjectTopPoint(mark, row, frame) && projectBaselinePoint(mark, row, frame, baseline) !== null;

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

const EPSILON_SQ = DEFAULT_EPSILON * DEFAULT_EPSILON;

const extractMappedBaselineVertices = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
  baseline: CanonicalPathBaseline,
  topMapped: ReadonlyArray<ReadonlyArray<number>>,
): Array<ReadonlyArray<number>> => {
  const roles = coordinateRoleNames(frame.roles);
  const roleIndex = roles.findIndex(role => role === baseline.role);
  const scale = roleIndex >= 0 ? frame.roles[baseline.role]?.scale : undefined;
  if (roles.length < 2 || roleIndex < 0 || scale === undefined) return [];

  const isFieldBinding = 'field' in baseline.binding;
  const staticValue = isFieldBinding ? NaN : mapPositionInput(baseline.binding, scale, undefined);
  if (!isFieldBinding && !Number.isFinite(staticValue)) return [];

  const vertices: Array<ReadonlyArray<number>> = [];
  if (topMapped.length === ordered.length) {
    for (let index = 0; index < ordered.length; index += 1) {
      const value = isFieldBinding ? mapPositionInput(baseline.binding, scale, ordered[index]) : staticValue;
      if (!Number.isFinite(value)) continue;
      const vertex = topMapped[index].slice();
      vertex[roleIndex] = value;
      vertices.push(vertex);
    }
    return vertices;
  }

  for (const row of ordered) {
    const mapped = mapBaselineRoles(mark, row, frame, baseline);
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
  let anchorX = NaN;
  let anchorY = NaN;
  let hasAnchor = false;
  for (const vertex of vertices) {
    const projected = frame.projectPoint(vertex);
    if (!isFinitePoint(projected)) return null;
    if (!hasAnchor) {
      anchorX = projected[0];
      anchorY = projected[1];
      hasAnchor = true;
    } else {
      const dx = projected[0] - anchorX;
      const dy = projected[1] - anchorY;
      if (dx * dx + dy * dy > EPSILON_SQ) return null;
    }
  }
  return hasAnchor ? [anchorX, anchorY] : null;
};

const areScreenPointsCollapsed = (points: ReadonlyArray<Position>): boolean => {
  if (points.length === 0) return false;
  const [anchorX, anchorY] = points[0];
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index][0] - anchorX;
    const dy = points[index][1] - anchorY;
    if (dx * dx + dy * dy > EPSILON_SQ) return false;
  }
  return true;
};

const projectDataVertices = (
  mark: IRPlotPathMark,
  ordered: Array<DataRecord>,
  frame: CoordinateFrame,
): Array<Position> =>
  ordered
    .map(row => projectRoleAnchor(mark, row, frame))
    .filter((candidate): candidate is Position => candidate !== null);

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

const buildBaselineCurveSegment = (
  mark: IRPlotPathMark,
  segmentEntries: PathRowSegment,
  frame: CoordinateFrame,
  {
    baseline,
    closed,
    projectionOptions,
  }: Pick<PathBaselineSegmentationOptions, 'baseline' | 'closed' | 'projectionOptions'>,
): CompiledPathSegment | null => {
  const segmentRows = segmentEntries.map(entry => entry.row);
  const curve = mark.properties?.curve ?? PathCurve.Linear;

  if (canUseCoordinatePolyline(frame, curve, mark.properties?.projection)) {
    const topMapped = extractMappedVertices(mark, segmentRows, frame);
    const bottomForwardMapped = extractMappedBaselineVertices(mark, segmentRows, frame, baseline, topMapped);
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

    const collapsedPoint = findCollapsedScreenPoint(frame, bottomVertices);
    if (collapsedPoint !== null) {
      return buildPathSegment(
        segmentEntries,
        {
          kind: 'commands',
          commands: closed
            ? [...topOpenCommands, { kind: 'close' }]
            : [...topOpenCommands, { kind: 'line', to: collapsedPoint }, { kind: 'close' }],
          standaloneFullArc: false,
        },
        { rows: segmentRows },
      );
    }

    const bottomForwardCommands = projectCoordinatePolyline(frame, bottomVertices, polylineOptions);
    if (bottomForwardCommands === null) return null;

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
  const bottomForward = segmentRows
    .map(row => projectBaselinePoint(mark, row, frame, baseline))
    .filter((candidate): candidate is Position => candidate !== null);
  if (top.length < 2 || bottomForward.length < 2) return null;

  if (areScreenPointsCollapsed(bottomForward)) {
    if (closed) {
      const closedTop = pointsToCompiledPathCurve(top, true, curve);
      return closedTop === null ? null : buildPathSegment(segmentEntries, closedTop, { rows: segmentRows });
    }
    const openTop = pointsToCompiledPathCurve(top, false, curve);
    if (openTop === null) return null;
    if (openTop.kind === 'commands') {
      return buildPathSegment(
        segmentEntries,
        {
          kind: 'commands',
          commands: [...openTop.commands, { kind: 'line', to: bottomForward[0] }, { kind: 'close' }],
          standaloneFullArc: false,
        },
        { rows: segmentRows },
      );
    }
    if (openTop.kind === 'smooth') {
      return buildPathSegment(
        segmentEntries,
        { kind: 'smoothBaseline', top: openTop, bottom: bottomForward[0] },
        { rows: segmentRows },
      );
    }
    return null;
  }

  const topLoop = closed ? [...top, top[0]] : top;
  const topCurve = pointsToCompiledPathCurve(topLoop, false, curve);
  if (topCurve === null) return null;

  if (isStepCurve(curve) && topCurve.kind === 'commands') {
    const bottomForwardLoop = closed ? [...bottomForward, bottomForward[0]] : bottomForward;
    const bottomForwardCurve = pointsToCompiledPathCurve(bottomForwardLoop, false, curve);
    if (bottomForwardCurve === null || bottomForwardCurve.kind !== 'commands') return null;
    const bottomReversedCommands = reversePathCommands(bottomForwardCurve.commands);
    if (bottomReversedCommands === null) return null;
    const combined = appendReturnPathCommands(topCurve.commands, bottomReversedCommands);
    return combined === null || !hasDrawablePathCommands(combined)
      ? null
      : buildPathSegment(
          segmentEntries,
          { kind: 'commands', commands: combined, standaloneFullArc: false },
          { rows: segmentRows },
        );
  }

  const bottom = bottomForward.slice().reverse();
  const bottomLoop = closed ? [bottom[bottom.length - 1], ...bottom] : bottom;
  const bottomCurve = pointsToCompiledPathCurve(bottomLoop, false, curve);
  if (bottomCurve === null) return null;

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
      { kind: 'smoothBaseline', top: topCurve, bottom: bottomCurve },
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
  baseline: CanonicalPathBaseline | undefined,
  onSkippedRow?: (entry: IndexedPathRow) => void,
): Array<PathRowSegment> => {
  const ordered = orderRows(entries, mark.encodings.order);
  const connectNulls = mark.properties?.connectNulls !== undefined && mark.properties.connectNulls !== false;
  const projectable = (row: DataRecord): boolean =>
    baseline === undefined ? canProjectTopPoint(mark, row, frame) : canProjectBaselinePoint(mark, row, frame, baseline);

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

/** 构建基线闭合（常量、逐行字段或范围比例）区域的纯领域曲线分段列表 */
export const buildBaselineCurveSegments = (
  mark: IRPlotPathMark,
  entries: Array<IndexedPathRow>,
  frame: CoordinateFrame,
  { baseline, closed, projectionOptions, onSkippedRow }: PathBaselineSegmentationOptions,
): Array<CompiledPathSegment> =>
  buildPathRowSegments(mark, entries, frame, baseline, onSkippedRow).flatMap(segmentEntries => {
    const segment = buildBaselineCurveSegment(mark, segmentEntries, frame, { baseline, closed, projectionOptions });
    return segment === null ? [] : [segment];
  });
