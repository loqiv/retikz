import type { IRChild } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';

import type { MarkChannels } from '../../../contract';
import { getChannelValueEvaluator, getUnencodedMarkProperty } from '../../../contract';
import type { CompiledIntervalMark } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { CoreMarkLoweringContext, RenderedDatumFact } from '../types';
import type { PlacedCellItem } from './cell-node';
import { buildCellGeometryNode, buildCellLayer } from './cell-node';
import {
  applyNodeChannelDeliveries,
  attachDatumLabel,
  attachMarkAnchor,
  attachMarkLayer,
  buildMarkInheritedMeta,
  buildNodeMarkLabels,
  createStaticNodeApplier,
  decorateDatum,
  mergeDatumEffectiveMeta,
} from './shared';

const ZERO_OFFSET: Vector2 = [0, 0];

/** 将已编译的区间图元下沉为 Core IR 图层 Scope，零二次单元投影，并正向推送最终定位事实与显式系列回退几何 */
export const lowerCompiledIntervalMark = (
  compiled: CompiledIntervalMark,
  channels: MarkChannels,
  markContext: CoreMarkLoweringContext | undefined,
): IRChild | null => {
  const { mark, locationSource, items } = compiled;
  const hasExplicitSeries = mark.encodings?.series !== undefined;
  const colorOf = getChannelValueEvaluator(channels, 'color');
  const authoredColor = mark.properties?.color;
  const authoredFill = mark.properties?.fill;
  const authoredStroke = mark.properties?.stroke;
  const defaultColor = authoredColor ?? channels.defaultColor;
  const placed: Array<PlacedCellItem> = [];
  let sharedShape: string | null | undefined;
  const fillOf =
    mark.encodings?.fill !== undefined && !colorOf ? getChannelValueEvaluator(channels, 'fill') : undefined;
  const strokeOf = mark.encodings?.stroke !== undefined ? getChannelValueEvaluator(channels, 'stroke') : undefined;
  const staticCellApplier = createStaticNodeApplier(mark);
  const deliveries = markContext?.deliveries;
  const diagnostics = markContext?.diagnostics;
  const collectDatumProvenance = markContext?.provenance?.context.datumProvenance === true;
  const locationCollector = markContext?.locationCollector;
  const offset = markContext?.offset ?? ZERO_OFFSET;
  const markLayerMeta = locationCollector !== undefined ? buildMarkInheritedMeta(mark, markContext) : undefined;
  const compiledSeriesAnchors: Array<Readonly<{ seriesValue: unknown; anchorPosition: Position }>> | undefined =
    locationCollector !== undefined && hasExplicitSeries ? [] : undefined;

  for (const item of items) {
    const { instance, occurrenceIndex, geometry, seriesValue } = item;
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;

    const lowerRow = (): void => {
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
                    seriesValue: collectDatumProvenance ? seriesValue : undefined,
                  },
                  markContext?.provenance,
                ),
                mark,
                instance,
                markContext,
              ),
              mark,
              { row, channels, deliveries },
            );

      let datumFact: RenderedDatumFact | undefined;
      if (locationCollector !== undefined && transformedIndex !== undefined) {
        if (collectDatumProvenance && markLayerMeta !== undefined && Array.isArray(node.position)) {
          const basePosition: Position =
            locationSource === 'projectCell' ? (geometry.anchor ?? geometry.position) : node.position;
          datumFact = {
            position: [basePosition[0] + offset[0], basePosition[1] + offset[1]],
            meta: mergeDatumEffectiveMeta(markLayerMeta, node.meta, markContext.scopeContext),
            ...(node.id === undefined ? {} : { id: node.id }),
            transformedIndex,
            markIndex: compiled.markIndex,
          };
        }
        if (compiledSeriesAnchors !== undefined && seriesValue != null) {
          const anchorBase = geometry.anchor ?? geometry.position;
          compiledSeriesAnchors.push({
            seriesValue,
            anchorPosition: [anchorBase[0] + offset[0], anchorBase[1] + offset[1]],
          });
        }
      }

      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
        ...(deferredStringShape !== undefined ? { deferredStringShape } : {}),
        ...(datumFact !== undefined ? { datumFact } : {}),
      });
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, lowerRow);
    } else {
      lowerRow();
    }
  }

  if (placed.length === 0) return null;

  if (locationCollector !== undefined && compiledSeriesAnchors !== undefined && compiledSeriesAnchors.length > 0) {
    locationCollector.recordIntervalSeriesScope({
      markIndex: compiled.markIndex,
      markType: mark.type,
      ...(markContext?.scopeContext === undefined ? {} : { scopeContext: markContext.scopeContext }),
      entries: compiledSeriesAnchors,
    });
  }

  const defaultFill = getUnencodedMarkProperty(mark, 'fill') ?? defaultColor ?? undefined;
  const defaultStroke = getUnencodedMarkProperty(mark, 'stroke');
  const layer = buildCellLayer(placed, mark, {
    sharedShape: typeof sharedShape === 'string' ? sharedShape : undefined,
    colorOf,
    defaultFill,
    defaultStroke,
    onEmit:
      locationCollector === undefined
        ? undefined
        : item => {
            if (item.datumFact !== undefined) locationCollector.recordDatumFact(item.datumFact);
          },
  });

  return attachMarkLayer(layer, mark, markContext);
};
