import type { IRChild, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import type { CoordinateFrame, InputMarkInstance, MarkChannels } from '../../../contract';
import {
  expandMarkInstances,
  getChannelValueEvaluator,
  getUnencodedMarkProperty,
  PlotWarningCode,
} from '../../../contract';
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
import type { IRPlotIntervalMark, IRPlotMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { PlacedCellItem } from '../_shared';
import {
  applyNodeChannelDeliveries,
  attachDatumLabel,
  attachMarkAnchor,
  attachMarkLayer,
  buildCellGeometryNode,
  buildCellLayer,
  buildNodeMarkLabels,
  createStaticNodeApplier,
  decorateDatum,
  formatUnsupportedMarkMessage,
} from '../_shared';
import type { MarkLoweringContext } from '../types';

/** 读取区间图元当前行的 series 字段值，供 datum meta 与系列拆分使用 */
const readCellSeriesValue = (mark: IRPlotMark, row: DataRecord | undefined): unknown =>
  row !== undefined && mark.type === PlotMark.Interval && mark.encodings?.series !== undefined
    ? readFieldPath(row, mark.encodings.series)
    : undefined;

/** 经统一单元投影契约将区间实例下沉为 Core 节点层；无可绘制图元时返回 null */
const lowerCells = (
  mark: IRPlotIntervalMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  markContext: MarkLoweringContext | undefined,
): IRScope | null => {
  if (!canProjectCell(frame)) return null;
  const coordinateProjection = markContext?.coordinateProjection;
  const staticProjection = parseCoordinateProjection(
    mark.properties?.projection,
    coordinateProjection,
    frame.type,
    'cell',
  );
  assertFixedRolesMapped(mark, frame);
  const intervalContext = buildIntervalContext(mark, frame, instances.kind === 'rows' ? instances.rows : []);
  const colorOf = getChannelValueEvaluator(channels, 'color');
  const authoredColor = mark.properties?.color;
  const authoredFill = mark.properties?.fill;
  const authoredStroke = mark.properties?.stroke;
  const authoredCornerRadius = mark.properties?.cornerRadius;
  const defaultColor = authoredColor ?? channels.defaultColor;
  const labelOf = channels.labelTexts?.[0];
  const placed: Array<PlacedCellItem> = [];
  let sharedShape: string | null | undefined;
  const fillOf =
    mark.encodings?.fill !== undefined && !colorOf ? getChannelValueEvaluator(channels, 'fill') : undefined;
  const strokeOf = mark.encodings?.stroke !== undefined ? getChannelValueEvaluator(channels, 'stroke') : undefined;
  const staticCellApplier = createStaticNodeApplier(mark);
  const projectionResolvers = collectCellProjectionResolvers(
    mark,
    coordinateProjection?.cellProjectionChannels,
    channels,
  );
  const deliveries = markContext?.deliveries;

  const connection = mark.properties?.connection;
  const staticCellOptions = buildCellProjectionOptions(connection, staticProjection, authoredCornerRadius);
  const diagnostics = markContext?.diagnostics;
  const rowOffset = markContext?.rowIndexOffset ?? 0;
  const collectDatumProvenance = markContext?.provenance?.context.datumProvenance === true;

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

    const lowerRow = (): void => {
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

      const deferredStringShape = typeof geometry.shape === 'string' ? geometry.shape : undefined;
      const cellNode = buildCellGeometryNode(geometry, { omitStringShape: true });

      const fill = row === undefined ? undefined : (fillOf?.(row) ?? (fillOf !== undefined ? authoredFill : undefined));
      if (fill !== undefined) cellNode.style = { ...cellNode.style, fill };
      const stroke =
        row === undefined ? undefined : (strokeOf?.(row) ?? (strokeOf !== undefined ? authoredStroke : undefined));
      if (stroke !== undefined) cellNode.style = { ...cellNode.style, stroke };
      if (row !== undefined) applyNodeChannelDeliveries(cellNode, mark, row, deliveries, staticCellApplier);
      else {
        staticCellApplier?.applyBase(cellNode);
        staticCellApplier?.applyDeferredShape?.(cellNode);
      }
      if (geometry.cornerRadius !== undefined) cellNode.cornerRadius = geometry.cornerRadius;
      else if (cellNode.cornerRadius !== undefined) delete cellNode.cornerRadius;

      const candidateShape = cellNode.shape !== undefined ? null : (deferredStringShape ?? null);
      if (sharedShape === undefined) sharedShape = candidateShape;
      else if (sharedShape !== candidateShape) sharedShape = null;

      const fixedLabels = row === undefined ? buildNodeMarkLabels(mark.properties?.label) : undefined;
      const node =
        row === undefined || transformedIndex === undefined
          ? attachMarkAnchor(
              { ...cellNode, ...(fixedLabels === undefined ? {} : { label: fixedLabels }) },
              mark,
              instance,
              markContext,
            )
          : attachDatumLabel(
              attachMarkAnchor(
                decorateDatum(
                  cellNode,
                  {
                    row,
                    transformedIndex,
                    markType: mark.type,
                    seriesValue: collectDatumProvenance ? readCellSeriesValue(mark, row) : undefined,
                  },
                  markContext?.provenance,
                ),
                mark,
                instance,
                markContext,
              ),
              mark,
              { row, labelResolver: labelOf, channels, deliveries },
            );
      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
        ...(deferredStringShape !== undefined ? { deferredStringShape } : {}),
      });
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, lowerRow);
    } else {
      lowerRow();
    }
  }

  const defaultFill = getUnencodedMarkProperty(mark, 'fill') ?? defaultColor ?? undefined;
  const defaultStroke = getUnencodedMarkProperty(mark, 'stroke');

  return placed.length === 0
    ? null
    : buildCellLayer(placed, mark, {
        sharedShape: typeof sharedShape === 'string' ? sharedShape : undefined,
        colorOf,
        defaultFill,
        defaultStroke,
      });
};

/** 将区间图元下沉为 Core IR 图层 Scope；非区间图元或无可绘制图元时返回 null，坐标帧不支持单元投影时抛出错误 */
export const lowerIntervalLayer = (
  mark: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx: MarkLoweringContext | undefined,
): IRChild | null => {
  if (mark.type !== PlotMark.Interval) return null;

  if (!canProjectCell(frame)) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const layer = lowerCells(mark, instances, frame, channels, ctx);

  return layer === null ? null : attachMarkLayer(layer, mark, ctx);
};
