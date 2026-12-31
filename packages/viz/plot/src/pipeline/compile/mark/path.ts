import type { IRPaintValue } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';

import type { CoordinateFrame, MarkChannels } from '../../../contract';
import { PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { InputMarkInstance } from '../../../providers';
import {
  assertFixedRolesMapped,
  parseCoordinateProjection,
  projectRoleAnchor,
  resolvePathBaseline,
  resolvePathSeriesField,
} from '../../../resolve';
import type { IRPlotMark, IRPlotPathMark } from '../../../schemas';
import { PathCurve, ProjectionMode } from '../../../schemas';
import { formatIdentifierSlug } from '../../provenance';
import type { IndexedPathRow } from './path-segments';
import {
  buildBaselineCurveSegments,
  buildLineCurveSegments,
  buildPathCurve,
  buildPathRowSegments,
  buildPathSegment,
  canUseCoordinatePolyline,
} from './path-segments';
import type {
  CompiledPathAnchorPoint,
  CompiledPathMark,
  CompiledPathSegment,
  CompiledPathSeriesGroup,
  MarkCompileContext,
} from './types';
import { formatUnsupportedMarkMessage } from './types';

/** 以分段首行作为代表行求值路径图元的填充或描边 paint，未绑定且无静态属性时按需计算回退值 */
export const evaluateMarkPaint = (
  mark: IRPlotMark,
  channels: MarkChannels,
  channel: 'fill' | 'stroke',
  rows: ReadonlyArray<DataRecord>,
  fallback?: IRPaintValue | (() => IRPaintValue | undefined),
): IRPaintValue | undefined => {
  const evaluator = channels.values?.[channel];
  if (evaluator !== undefined)
    return (evaluator(rows[0] ?? {}) as IRPaintValue | undefined) ?? mark.properties?.[channel];
  const staticPaint = mark.properties?.[channel];
  if (staticPaint !== undefined) return staticPaint;
  return typeof fallback === 'function' ? fallback() : fallback;
};

/** 编译路径图元：完成坐标系支持检查、投影与 `connectNulls` 静态校验、分段曲线投影及锚点预投影 */
export const compilePathMark = (
  mark: IRPlotPathMark,
  input: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx?: MarkCompileContext,
): CompiledPathMark | null => {
  const projectionMode = mark.properties?.projection;
  const rawProjectionOptions = mark.properties?.projectionOptions;
  if (projectionMode === ProjectionMode.Screen && rawProjectionOptions !== undefined) {
    throw new RetikzPlotError('plot: screen path projection cannot use projectionOptions');
  }

  if (input.kind === 'single') {
    parseCoordinateProjection(rawProjectionOptions, ctx?.coordinateProjection, frame.type, 'segment');
    return null;
  }

  const rows = input.rows;
  const baseline = resolvePathBaseline(mark);
  const closed = mark.properties?.closed ?? frame.roles.x.cyclic === true;
  if (frame.plotAreaGeometry === null) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const effectiveCurve = mark.properties?.curve ?? PathCurve.Linear;
  if (
    projectionMode === ProjectionMode.Coordinate &&
    !canUseCoordinatePolyline(frame, effectiveCurve, ProjectionMode.Coordinate)
  ) {
    throw new RetikzPlotError(
      `plot: coordinate projection is not supported with effective curve "${effectiveCurve}" on coordinate "${frame.type}"`,
    );
  }

  const projectionOptions = parseCoordinateProjection(
    rawProjectionOptions,
    ctx?.coordinateProjection,
    frame.type,
    'segment',
  );
  if (projectionOptions !== undefined) {
    if (!canUseCoordinatePolyline(frame, effectiveCurve, projectionMode)) {
      throw new RetikzPlotError(
        `plot: path projectionOptions override is not supported with effective curve "${effectiveCurve}" on coordinate "${frame.type}"`,
      );
    }
  }

  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;
  const indexedRows: Array<IndexedPathRow> = rows.map((row, index) => ({
    row,
    panelRowIndex: index,
    occurrenceIndex: rowOffset + index,
  }));

  const onSkippedRow = (entry: IndexedPathRow): void => {
    assertFixedRolesMapped(mark, frame);
    if (diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
      diagnostics.report({
        code: PlotWarningCode.SkippedPositionDatum,
        channel: 'position',
        row: entry.row,
        rowIndex: entry.occurrenceIndex,
        message: 'Path position field value is missing or unmappable; datum skipped',
      });
    }
  };

  const staticFill = mark.properties?.fill;
  const hasStaticFill = staticFill !== undefined && staticFill !== 'none';
  const hasConnectNullsStyle = typeof mark.properties?.connectNulls === 'object';
  if (hasConnectNullsStyle && (closed || baseline !== undefined || hasStaticFill)) {
    throw new RetikzPlotError(
      'plot: connectNulls stroke configuration requires an open unfilled path (not closed, encodings.baseline, or filled); use boolean connectNulls instead',
    );
  }

  const isOpenSegmentFilled = (segmentEntries: Array<IndexedPathRow>): boolean => {
    if (hasStaticFill) return true;
    if (mark.encodings.fill === undefined) return false;
    // 仅探测首条有效分段代表行；通道求值器本身纯无副作用，不会产生额外告警
    const firstValid = buildPathRowSegments(mark, segmentEntries, frame, undefined).at(0);
    if (firstValid === undefined || firstValid.length === 0) return false;
    const probeFill = evaluateMarkPaint(
      mark,
      channels,
      'fill',
      firstValid.map(entry => entry.row),
    );
    return probeFill !== undefined && probeFill !== 'none';
  };

  const buildLineSegments = (segmentEntries: Array<IndexedPathRow>): Array<CompiledPathSegment> =>
    !closed && !baseline && isOpenSegmentFilled(segmentEntries)
      ? buildPathRowSegments(mark, segmentEntries, frame, undefined, onSkippedRow).flatMap(run => {
          const runRows = run.map(entry => entry.row);
          const curve = buildPathCurve(mark, runRows, frame, false, projectionOptions);
          return curve === null ? [] : [buildPathSegment(run, curve, { rows: runRows })];
        })
      : buildLineCurveSegments(mark, segmentEntries, frame, { closed, projectionOptions, onSkippedRow });

  const projectAnchorPoints = (): Array<CompiledPathAnchorPoint> => {
    if (mark.anchorId === undefined) return [];
    const points: Array<CompiledPathAnchorPoint> = [];
    for (const [transformedIndex, row] of rows.entries()) {
      const position = projectRoleAnchor(mark, row, frame);
      if (position !== null) points.push({ transformedIndex, row, position });
    }
    return points;
  };

  const seriesField = resolvePathSeriesField(mark, rows);
  if (seriesField !== undefined) {
    const entriesBySeries = new Map<unknown, Array<IndexedPathRow>>();
    const rawSeriesValues = new Array<unknown>(indexedRows.length);
    for (let index = 0; index < indexedRows.length; index += 1) {
      const entry = indexedRows[index];
      const value = readFieldPath(entry.row, seriesField);
      rawSeriesValues[index] = value;
      let bucket = entriesBySeries.get(value);
      if (bucket === undefined) {
        bucket = [];
        entriesBySeries.set(value, bucket);
      }
      bucket.push(entry);
    }

    const seriesValues = inferCategoryDomain(rawSeriesValues);
    const plotId = ctx?.seriesIdPlotId;
    const seenIds = plotId !== undefined ? new Map<string, unknown>() : undefined;
    const seriesGroups: Array<CompiledPathSeriesGroup> = [];

    for (const series of seriesValues) {
      const seriesEntries = entriesBySeries.get(series) ?? [];
      const segments = baseline
        ? buildBaselineCurveSegments(mark, seriesEntries, frame, { baseline, closed, projectionOptions, onSkippedRow })
        : buildLineSegments(seriesEntries);

      if (segments.length === 0) continue;

      const baseId = plotId === undefined ? undefined : `${plotId}.series.${formatIdentifierSlug(series)}`;
      if (baseId !== undefined && seenIds !== undefined) {
        const prior = seenIds.get(baseId);
        if (prior !== undefined && prior !== series) {
          throw new RetikzPlotError(
            `plot: series values "${String(prior)}" and "${String(series)}" collide to the same series id "${baseId}"; series anchors must be unique`,
          );
        }
        seenIds.set(baseId, series);
      }

      seriesGroups.push({ series, segments });
    }

    if (seriesGroups.length === 0) return null;

    return {
      kind: 'path',
      mark,
      hasConnectNullsStyle,
      mode: 'series',
      seriesGroups,
      anchorPoints: projectAnchorPoints(),
    };
  }

  const segments = baseline
    ? buildBaselineCurveSegments(mark, indexedRows, frame, { baseline, closed, projectionOptions, onSkippedRow })
    : buildLineSegments(indexedRows);
  if (segments.length === 0) return null;

  return {
    kind: 'path',
    mark,
    hasConnectNullsStyle,
    mode: 'single',
    segments,
    anchorPoints: projectAnchorPoints(),
  };
};
