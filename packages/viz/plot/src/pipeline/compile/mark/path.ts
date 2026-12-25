import type { IRPaintValue } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';

import type { CoordinateFrame, InputMarkInstance, MarkChannels } from '../../../contract';
import { getChannelValueEvaluator, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { assertFixedRolesMapped, projectRoleAnchor } from '../../../providers';
import {
  parseCoordinateProjection,
  resolvePathClosure,
  resolvePathCurve,
  resolvePathSeriesField,
} from '../../../resolve';
import type { IRPlotMark, IRPlotPathMark } from '../../../schemas';
import { runWithDiagnosticsMuted } from '../../diagnostics';
import { formatIdentifierSlug } from '../../provenance';
import type { CompiledPathCurveSegment } from './path-segments';
import {
  buildClosureCurveSegments,
  buildLineCurveSegments,
  buildPathCurve,
  buildPathRowSegments,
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
  rows: Array<DataRecord>,
  fallback?: IRPaintValue | (() => IRPaintValue | undefined),
): IRPaintValue | undefined => {
  const evaluator = getChannelValueEvaluator(channels, channel);
  if (evaluator !== undefined) return evaluator(rows[0] ?? {}) ?? mark.properties?.[channel];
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
  if (input.kind === 'single') {
    parseCoordinateProjection(mark.properties?.projection, ctx?.coordinateProjection, frame.type, 'segment');
    return null;
  }

  const rows = input.rows;
  const closure = resolvePathClosure(mark);
  const closed = mark.properties?.closed ?? frame.defaultPathClosed ?? false;
  const needsClosedSupport = closure !== undefined || closed;
  if (frame.supportsPlotArea === false || (needsClosedSupport && frame.supportsClosedPath !== true)) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const projection = parseCoordinateProjection(
    mark.properties?.projection,
    ctx?.coordinateProjection,
    frame.type,
    'segment',
  );
  if (projection !== undefined) {
    const effectiveCurve = resolvePathCurve(mark.properties?.curve, frame);
    if (!canUseCoordinatePolyline(frame, effectiveCurve)) {
      throw new RetikzPlotError(
        `plot: path projection override is not supported with effective curve "${effectiveCurve}" on coordinate "${frame.type}"`,
      );
    }
  }

  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;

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

  const staticFill = mark.properties?.fill;
  const hasStaticFill = staticFill !== undefined && staticFill !== 'none';
  const hasConnectNullsStyle = typeof mark.properties?.connectNulls === 'object';
  if (hasConnectNullsStyle && (closed || closure !== undefined || hasStaticFill)) {
    throw new RetikzPlotError('plot: connectNulls stroke configuration requires an open unfilled path');
  }

  const isOpenSegmentFilled = (segmentRows: Array<DataRecord>): boolean => {
    if (hasStaticFill) return true;
    if (mark.encodings.fill === undefined) return false;
    // 仅探测首条有效分段代表行，且在静默诊断下读取，避免对被跳过行或非代表行误报 paint 告警
    const firstValid = buildPathRowSegments(mark, segmentRows, frame, undefined).at(0);
    if (firstValid === undefined || firstValid.length === 0) return false;
    const probeFill = runWithDiagnosticsMuted(diagnostics, () => evaluateMarkPaint(mark, channels, 'fill', firstValid));
    return probeFill !== undefined && probeFill !== 'none';
  };

  const buildLineSegments = (segmentRows: Array<DataRecord>): Array<CompiledPathCurveSegment> =>
    !closed && !closure && isOpenSegmentFilled(segmentRows)
      ? buildPathRowSegments(mark, segmentRows, frame, undefined, onSkippedRow).flatMap(run => {
          const curve = buildPathCurve(mark, run, frame, false, projection);
          return curve === null ? [] : [{ rows: run, curve }];
        })
      : buildLineCurveSegments(mark, segmentRows, frame, { closed, projection, onSkippedRow });

  const attachRepresentativeIndices = (
    rawSegments: ReadonlyArray<CompiledPathCurveSegment>,
  ): Array<CompiledPathSegment> =>
    rawSegments.map(segment => {
      const row = segment.rows.at(0);
      const representativeRowIndex = row === undefined ? undefined : peekRowIndex(row);
      return {
        ...segment,
        ...(representativeRowIndex === undefined ? {} : { representativeRowIndex }),
      };
    });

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
    const rowsBySeries = new Map<unknown, Array<DataRecord>>();
    const rawSeriesValues = new Array<unknown>(rows.length);
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const value = readFieldPath(row, seriesField);
      rawSeriesValues[index] = value;
      let bucket = rowsBySeries.get(value);
      if (bucket === undefined) {
        bucket = [];
        rowsBySeries.set(value, bucket);
      }
      bucket.push(row);
    }

    const seriesValues = inferCategoryDomain(rawSeriesValues);
    const plotId = ctx?.provenance?.context.plotId;
    const seenIds = ctx?.provenance !== undefined && plotId !== undefined ? new Map<string, unknown>() : undefined;
    const seriesGroups: Array<CompiledPathSeriesGroup> = [];

    for (const series of seriesValues) {
      const seriesRows = rowsBySeries.get(series) ?? [];
      const rawSegments = closure
        ? buildClosureCurveSegments(mark, seriesRows, frame, { closure, closed, projection, onSkippedRow })
        : buildLineSegments(seriesRows);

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

      if (rawSegments.length === 0) continue;
      seriesGroups.push({ series, segments: attachRepresentativeIndices(rawSegments) });
    }

    if (seriesGroups.length === 0) return null;

    return {
      kind: 'path',
      mark,
      markIndex: ctx?.markIndex ?? 0,
      hasConnectNullsStyle,
      mode: 'series',
      segments: [],
      seriesGroups,
      anchorPoints: projectAnchorPoints(),
    };
  }

  const rawSegments = closure
    ? buildClosureCurveSegments(mark, rows, frame, { closure, closed, projection, onSkippedRow })
    : buildLineSegments(rows);
  if (rawSegments.length === 0) return null;

  return {
    kind: 'path',
    mark,
    markIndex: ctx?.markIndex ?? 0,
    hasConnectNullsStyle,
    mode: 'single',
    segments: attachRepresentativeIndices(rawSegments),
    seriesGroups: [],
    anchorPoints: projectAnchorPoints(),
  };
};
