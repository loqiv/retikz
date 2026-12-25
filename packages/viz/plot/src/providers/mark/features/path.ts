import type { IRPaintValue, IRChild, IRCoordinate, IRPath, IRScope, IRStep } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { compareRowsByFieldPath, inferCategoryDomain, readFieldPath } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { Position } from '@retikz/math';

import type {
  CoordinateFrame,
  PlotFieldCollector,
  MarkChannels,
  MarkLoweringContext,
  MarkProvenance,
  PlotWarningReporter,
  CanonicalPathClosure,
} from '../../../contract';
import {
  buildSeriesPathMeta,
  formatIdentifierSlug,
  getChannelField,
  getPositionForRole,
  PlotWarningCode,
  resolvePathClosure,
  runWithDiagnosticRowIndex,
  runWithDiagnosticsMuted,
  parseCoordinateProjection,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotMark, IRPlotPathMark } from '../../../schemas';
import {
  DEFAULT_CONNECT_NULLS_DASH_PATTERN,
  PathClosureKind,
  PathCurve,
  PathMarkSchema,
  PlotMark,
} from '../../../schemas';
import {
  applyPathChannelDeliveries,
  assertFixedRolesMapped,
  attachMarkLayer,
  buildGeometryMarkLabels,
  collectCommonEncodingFields,
  createStaticPathApplier,
  DEFAULT_FILL,
  formatUnsupportedMarkMessage,
  getChannelValueResolver,
  LINE_STROKE_WIDTH,
  mapMarkRoles,
  mapRoleValue,
  projectRoleAnchor,
  readRoleValue,
} from '../_shared';
import type { MarkDefinition } from '../types';
import { pointsToCurveSteps } from './path-curve';

/** 读取路径图元单行数据的 `[x, y]` 位置通道原始值 */
export const readRolePosition = (mark: IRPlotPathMark, row: DataRecord): [unknown, unknown] => [
  readRoleValue(mark, 'x', row),
  readRoleValue(mark, 'y', row),
];

/** 解析当前坐标帧下生效的曲线类型；坐标系不支持轴单调曲线时回落为 `linear` */
const resolvePathCurve = (curve: PathCurve | undefined, frame: CoordinateFrame): PathCurve => {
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

const ZERO_BASELINE = 0;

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

type PathRowSegment = Array<DataRecord>;

type PathStepSegment = { rows: PathRowSegment; steps: Array<IRStep>; bridgesNulls?: boolean };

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

const buildPathRowSegments = (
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

const buildLineStepSegments = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  closed: boolean,
  projection?: JsonObject,
  onSkippedRow?: (row: DataRecord) => void,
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

const DEFAULT_NULL_CONNECTION_STYLE = { dashPattern: [...DEFAULT_CONNECT_NULLS_DASH_PATTERN] };

/** 通道描边生效后，仅覆盖跨缺值连接段 */
const applyNullConnectionStyle = (path: IRPath, segment: PathStepSegment, mark: IRPlotPathMark): IRPath => {
  if (!segment.bridgesNulls) return path;
  const connectNulls = mark.properties?.connectNulls;
  const overrides = typeof connectNulls === 'object' ? connectNulls : DEFAULT_NULL_CONNECTION_STYLE;
  return {
    ...path,
    style: mergeGraphicStyle(path.style, DEFAULT_NULL_CONNECTION_STYLE, overrides),
  };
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
  closure: CanonicalPathClosure,
  closed: boolean,
  projection?: JsonObject,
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

type PathClosureSegmentationOptions = {
  closure: CanonicalPathClosure;
  closed: boolean;
  projection?: JsonObject;
  onSkippedRow?: (row: DataRecord) => void;
};

const buildClosureStepSegments = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  { closure, closed, projection, onSkippedRow }: PathClosureSegmentationOptions,
): Array<PathStepSegment> =>
  buildPathRowSegments(mark, rows, frame, closure, onSkippedRow).flatMap(segmentRows => {
    const segment = buildClosureStepSegment(mark, segmentRows, frame, closure, closed, projection);
    return segment === null ? [] : [segment];
  });

/** 多系列 series 拆分通用：每条 series 一个 Scope，内部承载一个或多个 Path segment */
type SeriesPathBuilder = (seriesRows: Array<DataRecord>) => Array<PathStepSegment>;

const buildPathMarkOptions = (mark: IRPlotPathMark): Partial<Pick<IRPath, 'marks' | 'arrow'>> => ({
  ...(mark.properties?.marks === undefined ? {} : { marks: mark.properties.marks }),
  ...(mark.properties?.arrow === undefined ? {} : { arrow: mark.properties.arrow }),
});

/** 按系列字段拆分数据行并为每个非空系列构造独立 Core Scope；不同系列值规整后碰撞同一系列锚点 id 时抛出错误 */
export const buildSeriesPathScopes = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  seriesField: string,
  {
    buildSteps,
    paintOf,
  }: {
    buildSteps: SeriesPathBuilder;
    paintOf: (seriesRows: Array<DataRecord>) => Partial<Pick<NonNullable<IRPath['style']>, 'fill' | 'stroke'>>;
  },
  {
    channels,
    markProvenance,
    diagnostics,
    rowIndexOf,
  }: {
    channels: MarkChannels;
    markProvenance: MarkProvenance | undefined;
    diagnostics?: PlotWarningReporter;
    rowIndexOf?: (row: DataRecord) => number | undefined;
  },
): Array<IRScope> => {
  const rowsBySeries = new Map<unknown, Array<DataRecord>>();
  const rawSeriesValues = new Array<unknown>(rows.length);
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const value = readFieldPath(row, seriesField);
    rawSeriesValues[i] = value;
    let bucket = rowsBySeries.get(value);
    if (bucket === undefined) {
      bucket = [];
      rowsBySeries.set(value, bucket);
    }
    bucket.push(row);
  }
  const seriesValues = inferCategoryDomain(rawSeriesValues);
  const plotId = markProvenance?.context.plotId;
  const seenIds = markProvenance && plotId !== undefined ? new Map<string, unknown>() : undefined;
  const scopes: Array<IRScope> = [];
  const staticPathApplier = createStaticPathApplier(mark);

  for (const series of seriesValues) {
    const seriesRows = rowsBySeries.get(series) ?? [];
    const segments = buildSteps(seriesRows);
    const baseId = plotId === undefined ? undefined : `${plotId}.series.${formatIdentifierSlug(series)}`;
    if (baseId !== undefined && seenIds) {
      const prior = seenIds.get(baseId);
      if (prior !== undefined && prior !== series) {
        throw new RetikzPlotError(
          `plot: series values "${String(prior)}" and "${String(series)}" collide to the same series id "${baseId}"; series anchors must be unique`,
        );
      }

      seenIds.set(baseId, series);
    }

    const paths: Array<IRPath> = [];

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      const row = segment.rows[0] ?? {};
      const rowIndex = rowIndexOf?.(row);
      const buildSegmentPath = (): IRPath => {
        const label = buildGeometryMarkLabels(mark.properties?.label, {
          mark,
          row,
          labelResolver: channels.labelTexts?.[0],
          encodings: mark.encodings.label,
          channels,
        });
        const path: IRPath = {
          type: 'path',
          ...buildPathMarkOptions(mark),
          style: paintOf(segment.rows),
          ...(label !== undefined ? { label } : {}),
          children: segment.steps,
        };
        staticPathApplier?.(path);
        applyPathChannelDeliveries(path, mark, row, channels);
        return path;
      };
      const path =
        rowIndex !== undefined && diagnostics !== undefined
          ? runWithDiagnosticRowIndex(diagnostics, rowIndex, buildSegmentPath)
          : buildSegmentPath();
      if (baseId !== undefined && segments.length > 1) {
        path.id = `${baseId}.segment.${index + 1}`;
      }

      paths.push(applyNullConnectionStyle(path, segment, mark));
    }

    if (paths.length === 0) continue;

    scopes.push({
      type: 'scope',
      ...(baseId !== undefined ? { id: baseId } : {}),
      ...(markProvenance ? { meta: buildSeriesPathMeta(mark.type, markProvenance.markIndex, series) } : {}),
      children: paths,
    });
  }

  return scopes;
};

/** 以分段首行作为代表行解析路径图元的填充或描边 paint，未绑定且无静态属性时按需计算回退值 */
const resolveMarkPaint = (
  mark: IRPlotMark,
  channels: MarkChannels,
  channel: 'fill' | 'stroke',
  rows: Array<DataRecord>,
  fallback?: IRPaintValue | (() => IRPaintValue | undefined),
): IRPaintValue | undefined => {
  const resolver = getChannelValueResolver(channels, channel);
  if (resolver !== undefined) return resolver(rows[0] ?? {}) ?? mark.properties?.[channel];
  const staticPaint = mark.properties?.[channel];
  if (staticPaint !== undefined) return staticPaint;
  return typeof fallback === 'function' ? fallback() : fallback;
};

/**
 * 显式 series + color 字段并存时，校验 color 在每个 series 组内恒定（否则 fail-loud）
 */
const assertColorConstantWithinSeries = (rows: Array<DataRecord>, seriesField: string, colorField: string): void => {
  const colorsBySeries = new Map<unknown, Set<unknown>>();

  for (const row of rows) {
    const seriesValue = readFieldPath(row, seriesField);
    const colorValue = readFieldPath(row, colorField);
    if (colorValue === null || colorValue === undefined) continue;
    const set = colorsBySeries.get(seriesValue) ?? new Set<unknown>();
    set.add(colorValue);
    colorsBySeries.set(seriesValue, set);
  }

  for (const [seriesValue, colors] of colorsBySeries) {
    if (colors.size > 1) {
      throw new RetikzPlotError(
        `plot: color field "${colorField}" is not constant within series "${String(seriesValue)}"; color must be constant per series, or split by color instead of setting series`,
      );
    }
  }
};

/** 解析路径图元的有效系列分组字段（显式 series 优先，否则隐式按 color 分组）；显式 series 与 color 并存且组内颜色不恒定时抛出错误 */
export const resolvePathSeriesField = (mark: IRPlotMark, rows: Array<DataRecord>): string | undefined => {
  if (mark.type !== PlotMark.Path) return undefined;

  const colorField = mark.encodings.color === undefined ? undefined : getChannelField(mark.encodings.color);
  if (mark.encodings.series) {
    if (colorField && colorField !== mark.encodings.series)
      assertColorConstantWithinSeries(rows, mark.encodings.series, colorField);
    return mark.encodings.series;
  }

  return colorField;
};

/** 折线（path mark）：单线（常量 color → stroke）或多系列（series 拆多线、各取系列色）（坐标系无关） */
const lowerPath = (
  mark: IRPlotMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  channels: MarkChannels,
  markContext?: Pick<MarkLoweringContext, 'provenance' | 'diagnostics' | 'rowIndexOffset'>,
): IRScope | null => {
  if (mark.type !== PlotMark.Path) return null;
  const projection = parseCoordinateProjection(mark.properties?.projection, frame, 'segment');

  const markProvenance = markContext?.provenance;
  const diagnostics = markContext?.diagnostics;
  const rowOffset = markContext?.rowIndexOffset ?? 0;

  let occurrenceQueues: Map<DataRecord, Array<number>> | undefined;
  let occurrenceFirst: Map<DataRecord, number> | undefined;
  if (diagnostics !== undefined) {
    occurrenceQueues = new Map();
    occurrenceFirst = new Map();
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const occurrenceIndex = rowOffset + index;
      const existing = occurrenceQueues.get(row);
      if (existing === undefined) {
        occurrenceQueues.set(row, [occurrenceIndex]);
        occurrenceFirst.set(row, occurrenceIndex);
      } else {
        existing.push(occurrenceIndex);
      }
    }
  }
  const consumeRowIndex = (row: DataRecord): number | undefined => {
    const queue = occurrenceQueues?.get(row);
    if (queue === undefined || queue.length === 0) return occurrenceFirst?.get(row);
    return queue.shift();
  };
  const peekRowIndex = (row: DataRecord): number | undefined => {
    const queue = occurrenceQueues?.get(row);
    return queue !== undefined && queue.length > 0 ? queue[0] : occurrenceFirst?.get(row);
  };

  const onSkippedRow = (row: DataRecord): void => {
    assertFixedRolesMapped(mark, frame);
    if (diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
      diagnostics.report({
        code: PlotWarningCode.SkippedPositionDatum,
        channel: 'position',
        row,
        rowIndex: consumeRowIndex(row),
        message: 'Path position field value is missing or unmappable; datum skipped',
      });
    }
  };
  const colorOf = getChannelValueResolver(channels, 'color');
  const authoredColor = mark.properties?.color;
  const defaultColor = authoredColor ?? channels.defaultColor;
  const closure = resolvePathClosure(mark);
  const closed = mark.properties?.closed ?? frame.defaultPathClosed ?? false;
  const seriesField = resolvePathSeriesField(mark, rows);
  const staticStroke = mark.properties?.stroke ?? defaultColor ?? DEFAULT_FILL;
  const staticFill = mark.properties?.fill;
  const hasStaticFill = staticFill !== undefined && staticFill !== 'none';
  const hasConnectNullsStyle = typeof mark.properties?.connectNulls === 'object';
  if (hasConnectNullsStyle && (closed || closure !== undefined || hasStaticFill)) {
    throw new RetikzPlotError('plot: connectNulls stroke configuration requires an open unfilled path');
  }

  const assertConnectNullsUnfilled = (fill: IRPaintValue | undefined): void => {
    if (hasConnectNullsStyle && fill !== undefined && fill !== 'none') {
      throw new RetikzPlotError('plot: connectNulls stroke configuration requires an open unfilled path');
    }
  };

  const isOpenSegmentFilled = (segmentRows: Array<DataRecord>): boolean => {
    if (hasStaticFill) return true;
    if (mark.encodings.fill === undefined) return false;
    // 仅探测首条有效分段代表行，且在静默诊断下读取，避免对被跳过行或非代表行误报 paint 告警
    const firstValid = buildPathRowSegments(mark, segmentRows, frame, undefined).at(0);
    if (firstValid === undefined || firstValid.length === 0) return false;
    const probeFill = runWithDiagnosticsMuted(diagnostics, () => resolveMarkPaint(mark, channels, 'fill', firstValid));
    return probeFill !== undefined && probeFill !== 'none';
  };

  const lineSegments = (segmentRows: Array<DataRecord>): Array<PathStepSegment> =>
    !closed && !closure && isOpenSegmentFilled(segmentRows)
      ? buildPathRowSegments(mark, segmentRows, frame, undefined, onSkippedRow).flatMap(run => {
          const steps = pointsToCurveSteps(
            buildOutlinePoints(mark, run, frame, false, projection),
            false,
            resolvePathCurve(mark.properties?.curve, frame),
          );
          return steps === null ? [] : [{ rows: run, steps }];
        })
      : buildLineStepSegments(mark, segmentRows, frame, closed, projection, onSkippedRow);
  if (seriesField) {
    const seriesScopes = buildSeriesPathScopes(
      mark,
      rows,
      seriesField,
      {
        buildSteps: seriesRows =>
          closure
            ? buildClosureStepSegments(mark, seriesRows, frame, { closure, closed, projection, onSkippedRow })
            : lineSegments(seriesRows),
        paintOf: seriesRows => {
          const fill = resolveMarkPaint(mark, channels, 'fill', seriesRows, undefined);
          assertConnectNullsUnfilled(fill);
          return {
            stroke:
              resolveMarkPaint(
                mark,
                channels,
                'stroke',
                seriesRows,
                () => colorOf?.(seriesRows[0]) ?? authoredColor ?? DEFAULT_FILL,
              ) ?? DEFAULT_FILL,
            ...(fill !== undefined ? { fill } : {}),
          };
        },
      },
      { channels, markProvenance, diagnostics, rowIndexOf: peekRowIndex },
    );
    return seriesScopes.length === 0
      ? null
      : {
          type: 'scope',
          children: seriesScopes,
          defaults: {
            path: {
              style: { strokeWidth: LINE_STROKE_WIDTH },
            },
          },
        };
  }

  const segments = closure
    ? buildClosureStepSegments(mark, rows, frame, { closure, closed, projection, onSkippedRow })
    : lineSegments(rows);
  if (segments.length === 0) return null;

  const staticPathApplier = createStaticPathApplier(mark);
  const deliveredPaths = segments.flatMap(segment => {
    const row = segment.rows[0] ?? {};
    const rowIndex = peekRowIndex(row);
    const buildDelivered = (): IRPath => {
      const fill = resolveMarkPaint(mark, channels, 'fill', segment.rows);
      assertConnectNullsUnfilled(fill);
      const label = buildGeometryMarkLabels(mark.properties?.label, {
        mark,
        row,
        labelResolver: channels.labelTexts?.[0],
        encodings: mark.encodings.label,
        channels,
      });

      const path: IRPath = {
        type: 'path',
        ...buildPathMarkOptions(mark),
        style: {
          ...(fill === undefined ? {} : { fill }),
          stroke: resolveMarkPaint(
            mark,
            channels,
            'stroke',
            segment.rows,
            () => colorOf?.(row) ?? defaultColor ?? DEFAULT_FILL,
          ),
        },
        ...(label !== undefined ? { label } : {}),
        children: segment.steps,
      };
      staticPathApplier?.(path);
      applyPathChannelDeliveries(path, mark, row, channels);
      return path;
    };
    const delivered =
      rowIndex !== undefined && diagnostics !== undefined
        ? runWithDiagnosticRowIndex(diagnostics, rowIndex, buildDelivered)
        : buildDelivered();
    return [applyNullConnectionStyle(delivered, segment, mark)];
  });
  if (deliveredPaths.length === 0) return null;

  return {
    type: 'scope',
    children: deliveredPaths,
    defaults: {
      path: {
        style: {
          ...(staticFill !== undefined ? { fill: staticFill } : {}),
          stroke: staticStroke,
          strokeWidth: LINE_STROKE_WIDTH,
        },
      },
    },
  };
};

/** 为 Path datum anchor 按当前 coordinate roles 投影稳定坐标 */
const registerPathAnchorCoordinates = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  ctx: MarkLoweringContext | undefined,
): Array<IRCoordinate> => {
  if (mark.anchorId === undefined || ctx?.anchors === undefined) return [];

  const coordinates: Array<IRCoordinate> = [];
  for (const [transformedIndex, row] of rows.entries()) {
    const position = projectRoleAnchor(mark, row, frame);
    if (position === null) continue;

    const owner = {
      kind: 'row' as const,
      markType: mark.type,
      markId: mark.id,
      markIndex: ctx.markIndex,
      transformedIndex,
    };
    const identity = ctx.anchors.identify(mark.anchorId, { kind: 'row', row, transformedIndex }, owner);
    coordinates.push(ctx.anchors.coordinate(identity.id, position, owner));
    ctx.targets?.register(identity, owner, 'coordinate');
  }

  return coordinates;
};

/** 将路径图元与数据行下沉为 Core IR 图层 Scope；无可绘制路径时返回 null，坐标系不支持当前路径配置时抛出错误 */
export const lowerPathLayer = (
  mark: IRPlotMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx: MarkLoweringContext | undefined,
): IRChild | null => {
  const closure = mark.type === PlotMark.Path ? resolvePathClosure(mark) : undefined;
  const effectiveClosed =
    mark.type === PlotMark.Path ? (mark.properties?.closed ?? frame.defaultPathClosed ?? false) : false;
  const needsClosedSupport = mark.type === PlotMark.Path && (closure !== undefined || effectiveClosed);
  if (frame.supportsPlotArea === false || (needsClosedSupport && frame.supportsClosedPath !== true)) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const layer = lowerPath(mark, rows, frame, channels, ctx);
  if (layer === null || mark.type !== PlotMark.Path) return layer;

  const coordinates = registerPathAnchorCoordinates(mark, rows, frame, ctx);
  const anchoredLayer = coordinates.length === 0 ? layer : { ...layer, children: [...coordinates, ...layer.children] };

  return attachMarkLayer(anchoredLayer, mark, ctx);
};

/** 收集 path mark 独有字段：连接顺序、series 拆分与逐行堆叠闭合基线字段 */
const collectPathMarkChannelFields = (mark: IRPlotPathMark, fields: PlotFieldCollector): void => {
  fields.addFields(mark.encodings.order, mark.encodings.series, mark.encodings.closure?.baseline);
};

/** 内置 path mark definition */
export const pathMarkDefinition: MarkDefinition<IRPlotPathMark> = {
  schema: PathMarkSchema,
  host: 'path',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectCommonEncodingFields(mark, fields);
    collectPathMarkChannelFields(mark, fields);
  },
  lower: (mark, input, frame, channels, context) => {
    if (input.kind === 'single') {
      parseCoordinateProjection(mark.properties?.projection, frame, 'segment');
      return null;
    }
    return lowerPathLayer(mark, input.rows, frame, channels, context);
  },
};
