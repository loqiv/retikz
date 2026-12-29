import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';

import type { CellProjectionOptions, CoordinateFrame, MarkChannels } from '../../../contract';
import { PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { canProjectCell, projectCoordinateCell } from '../../../geometry';
import type { InputMarkInstance } from '../../../providers';
import { buildIntervalContext, buildMarkCell, expandMarkInstances } from '../../../providers';
import { assertFixedRolesMapped, parseCoordinateProjection } from '../../../resolve';
import type { IRPlotIntervalMark } from '../../../schemas';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { CompiledIntervalItem, CompiledIntervalMark, MarkCompileContext } from './types';
import { formatUnsupportedMarkMessage } from './types';

type CellProjectionEvaluatorEntry = readonly [string, (row: DataRecord) => JsonValue | undefined];

const collectCellProjectionEvaluators = (
  mark: IRPlotIntervalMark,
  cellProjectionChannels: Readonly<Record<string, string>> | undefined,
  channels: MarkChannels | undefined,
): Array<CellProjectionEvaluatorEntry> => {
  const evaluators: Array<CellProjectionEvaluatorEntry> = [];
  const customChannels = mark.encodings?.channels;
  if (cellProjectionChannels === undefined || customChannels === undefined || channels === undefined) {
    return evaluators;
  }

  for (const channelName in cellProjectionChannels) {
    if (!Object.hasOwn(cellProjectionChannels, channelName) || !Object.hasOwn(customChannels, channelName)) continue;
    const evaluate = channels.values?.[channelName];
    if (evaluate !== undefined) evaluators.push([cellProjectionChannels[channelName], evaluate]);
  }
  return evaluators;
};

const mergeRowCellProjection = (
  staticProjection: JsonObject | undefined,
  projectionEvaluators: ReadonlyArray<CellProjectionEvaluatorEntry>,
  row: DataRecord | undefined,
): JsonObject | undefined => {
  if (row === undefined || projectionEvaluators.length === 0) return staticProjection;

  let dynamic: JsonObject | undefined;
  for (const [optionKey, evaluate] of projectionEvaluators) {
    const value = evaluate(row);
    if (value === undefined) continue;
    if (dynamic === undefined) dynamic = staticProjection === undefined ? {} : { ...staticProjection };
    dynamic[optionKey] = value;
  }
  return dynamic ?? staticProjection;
};

const buildCellProjectionOptions = (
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
  const projectionEvaluators = collectCellProjectionEvaluators(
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

      const rowProjection = mergeRowCellProjection(staticProjection, projectionEvaluators, row);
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

    runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, compileRow);
  }

  if (items.length === 0) return null;

  return {
    kind: 'interval',
    mark,
    markIndex: ctx?.markIndex ?? 0,
    locationSource: typeof frame.projectCell === 'function' ? 'projectCell' : 'defaultContour',
    items,
  };
};
