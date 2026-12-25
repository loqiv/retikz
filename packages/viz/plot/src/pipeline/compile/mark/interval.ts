import { readFieldPath } from '@retikz/data';

import type { CoordinateFrame, InputMarkInstance, MarkChannels } from '../../../contract';
import { expandMarkInstances, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { canProjectCell, projectCoordinateCell } from '../../../geometry';
import {
  assertFixedRolesMapped,
  buildCellProjectionOptions,
  buildIntervalContext,
  buildMarkCell,
  collectCellProjectionResolvers,
  mergeRowCellProjection,
} from '../../../providers';
import { parseCoordinateProjection } from '../../../resolve';
import type { IRPlotIntervalMark } from '../../../schemas';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { CompiledIntervalItem, CompiledIntervalMark, MarkCompileContext } from './types';
import { formatUnsupportedMarkMessage } from './types';

/** 编译区间图元：一次性完成单元投影与伴生投影通道解析，供下沉与定位共享且不二次投影 */
export const compileIntervalMark = (
  mark: IRPlotIntervalMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx?: MarkCompileContext,
): CompiledIntervalMark | null => {
  if (!canProjectCell(frame)) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const coordinateProjection = ctx?.coordinateProjection;
  const staticProjection = parseCoordinateProjection(
    mark.properties?.projection,
    coordinateProjection,
    frame.type,
    'cell',
  );
  assertFixedRolesMapped(mark, frame);
  const intervalContext = buildIntervalContext(mark, frame, instances.kind === 'rows' ? instances.rows : []);
  const projectionResolvers = collectCellProjectionResolvers(
    mark,
    coordinateProjection?.cellProjectionChannels,
    channels,
  );
  const connection = mark.properties?.connection;
  const authoredCornerRadius = mark.properties?.cornerRadius;
  const staticCellOptions = buildCellProjectionOptions(connection, staticProjection, authoredCornerRadius);
  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;
  const seriesField = mark.encodings?.series;
  const items: Array<CompiledIntervalItem> = [];

  for (const instance of expandMarkInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;

    const reportSkippedDatum = (): void => {
      if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
        diagnostics.report({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'position',
          row,
          rowIndex: occurrenceIndex,
          message: 'Interval position or bound field value is missing or unmappable; datum skipped',
        });
      }
    };

    const compileRow = (): void => {
      const cell = buildMarkCell(mark, row, frame, intervalContext);
      if (!cell) {
        reportSkippedDatum();
        return;
      }

      const rowProjection = mergeRowCellProjection(staticProjection, projectionResolvers, row);
      const geometry = projectCoordinateCell(
        frame,
        cell,
        rowProjection === staticProjection
          ? staticCellOptions
          : buildCellProjectionOptions(connection, rowProjection, authoredCornerRadius),
      );
      if (geometry === null) {
        reportSkippedDatum();
        return;
      }

      const seriesValue = row !== undefined && seriesField !== undefined ? readFieldPath(row, seriesField) : undefined;
      items.push({
        instance,
        ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
        geometry,
        ...(seriesValue !== undefined ? { seriesValue } : {}),
      });
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, compileRow);
    } else {
      compileRow();
    }
  }

  if (items.length === 0) return null;

  return {
    kind: 'interval',
    mark,
    markIndex: ctx?.markIndex ?? 0,
    locationSource: frame.projectCell !== undefined ? 'projectCell' : 'defaultContour',
    hasExplicitSeries: seriesField !== undefined,
    items,
  };
};
