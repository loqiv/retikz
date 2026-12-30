import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';

import type { CellProjectionOptions, CoordinateFrame, MarkChannels } from '../../../contract';
import { getChannelField, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { canProjectCell, projectCoordinateCell } from '../../../geometry';
import type { InputMarkInstance } from '../../../providers';
import { buildIntervalContext, buildMarkCell, expandMarkInstances } from '../../../providers';
import { assertFixedRolesMapped, parseCoordinateProjection, reportChannelRowFailure } from '../../../resolve';
import type { IRPlotIntervalMark } from '../../../schemas';
import type { CompiledIntervalItem, CompiledIntervalMark, MarkCompileContext } from './types';
import { formatUnsupportedMarkMessage } from './types';

type CellProjectionEvaluatorEntry = readonly [
  channelName: string,
  optionKey: string,
  evaluate: (row: DataRecord) => JsonValue | undefined,
];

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
    if (evaluate !== undefined) evaluators.push([channelName, cellProjectionChannels[channelName], evaluate]);
  }
  return evaluators;
};

const mergeRowCellProjection = (
  staticProjection: JsonObject | undefined,
  projectionEvaluators: ReadonlyArray<CellProjectionEvaluatorEntry>,
  row: DataRecord | undefined,
  onMissing?: (channelName: string) => void,
): JsonObject | undefined => {
  if (row === undefined || projectionEvaluators.length === 0) return staticProjection;

  let dynamic: JsonObject | undefined;
  for (const [channelName, optionKey, evaluate] of projectionEvaluators) {
    const value = evaluate(row);
    if (value === undefined) {
      onMissing?.(channelName);
      continue;
    }
    if (dynamic === undefined) dynamic = staticProjection === undefined ? {} : { ...staticProjection };
    dynamic[optionKey] = value;
  }
  return dynamic ?? staticProjection;
};

const buildCellProjectionOptions = (
  mode: CellProjectionOptions['mode'],
  params: JsonObject | undefined,
  cornerRadius: number | undefined,
): CellProjectionOptions | undefined => {
  if (mode === undefined && params === undefined && cornerRadius === undefined) return undefined;
  const options: CellProjectionOptions = {};
  if (mode !== undefined) options.mode = mode;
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
  const staticProjectionOptions = parseCoordinateProjection(
    mark.properties?.projectionOptions,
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
  const projectionMode = mark.properties?.projection;
  const authoredCornerRadius = mark.properties?.cornerRadius;
  const staticCellOptions = buildCellProjectionOptions(projectionMode, staticProjectionOptions, authoredCornerRadius);
  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;
  const seriesField = mark.encodings?.series;
  const customChannels = mark.encodings?.channels;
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

    const cell = buildMarkCell(mark, row, frame, intervalContext);
    if (!cell) {
      reportSkippedDatum();
      continue;
    }

    const rowProjectionOptions = mergeRowCellProjection(
      staticProjectionOptions,
      projectionEvaluators,
      row,
      diagnostics !== undefined && row !== undefined && projectionEvaluators.length > 0
        ? channelName => {
            const binding = customChannels?.[channelName];
            const field = binding === undefined ? undefined : getChannelField(binding);
            reportChannelRowFailure(diagnostics, {
              channel: channelName,
              ...(field === undefined ? {} : { field }),
              row,
              ...(occurrenceIndex === undefined ? {} : { rowIndex: occurrenceIndex }),
              raw: field === undefined ? undefined : readFieldPath(row, field),
            });
          }
        : undefined,
    );
    const geometry = projectCoordinateCell(
      frame,
      cell,
      rowProjectionOptions === staticProjectionOptions
        ? staticCellOptions
        : buildCellProjectionOptions(projectionMode, rowProjectionOptions, authoredCornerRadius),
    );
    if (geometry === null) {
      reportSkippedDatum();
      continue;
    }

    const seriesValue = row !== undefined && seriesField !== undefined ? readFieldPath(row, seriesField) : undefined;
    items.push({
      instance,
      ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
      geometry,
      ...(seriesValue !== undefined ? { seriesValue } : {}),
    });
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
