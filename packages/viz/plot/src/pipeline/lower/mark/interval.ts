import type { IRChild, IRNode, IRNodeDefault, IRPaintValue } from '@retikz/core';
import type { Position } from '@retikz/math';

import type { MarkChannels } from '../../../contract';
import { getChannelValueEvaluator, getUnencodedMarkProperty } from '../../../contract';
import type { CompiledIntervalMark } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { CoreMarkLoweringContext, RenderedDatumFact } from '../types';
import {
  applyNodeChannelDeliveries,
  applyRowFillStroke,
  attachMarkLayer,
  buildCellGeometryNode,
  buildConstantNodeStyleOverrides,
  buildMarkInheritedMeta,
  buildNodeMarkScope,
  buildRenderedDatumFact,
  createStaticNodeApplier,
  DEFAULT_FILL,
  finalizeDatumNode,
  ZERO_OFFSET,
} from './shared';

type PlacedCellItem = {
  color: string | undefined;
  node: IRNode;
  deferredStringShape?: string;
  datumFact?: RenderedDatumFact;
};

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
  const defaultColor = authoredColor ?? channels.defaultColor;
  const placed: Array<PlacedCellItem> = [];
  let sharedShape: string | null | undefined;
  const paintFallback = {
    fillOf: mark.encodings?.fill !== undefined && !colorOf ? getChannelValueEvaluator(channels, 'fill') : undefined,
    authoredFill: mark.properties?.fill,
    strokeOf: mark.encodings?.stroke !== undefined ? getChannelValueEvaluator(channels, 'stroke') : undefined,
    authoredStroke: mark.properties?.stroke,
  };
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

    runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, () => {
      const deferredStringShape = typeof geometry.shape === 'string' ? geometry.shape : undefined;
      const cellNode = buildCellGeometryNode(geometry, { omitStringShape: true });

      applyRowFillStroke(cellNode, row, paintFallback);
      if (row !== undefined) {
        applyNodeChannelDeliveries(cellNode, mark, row, deliveries, staticCellApplier);
      } else {
        staticCellApplier?.applyBase(cellNode);
        staticCellApplier?.applyDeferredShape?.(cellNode);
      }
      if (geometry.cornerRadius !== undefined) cellNode.cornerRadius = geometry.cornerRadius;
      else if (cellNode.cornerRadius !== undefined) delete cellNode.cornerRadius;

      const candidateShape = cellNode.shape !== undefined ? null : (deferredStringShape ?? null);
      if (sharedShape === undefined) sharedShape = candidateShape;
      else if (sharedShape !== candidateShape) sharedShape = null;

      const node = finalizeDatumNode(cellNode, mark, instance, markContext, {
        channels,
        deliveries,
        seriesValue: collectDatumProvenance ? seriesValue : undefined,
      });

      const datumFact = Array.isArray(node.position)
        ? buildRenderedDatumFact(
            locationSource === 'projectCell' ? (geometry.anchor ?? geometry.position) : node.position,
            node,
            transformedIndex,
            compiled.markIndex,
            markLayerMeta,
            markContext,
          )
        : undefined;
      if (compiledSeriesAnchors !== undefined && transformedIndex !== undefined && seriesValue != null) {
        const anchorBase = geometry.anchor ?? geometry.position;
        compiledSeriesAnchors.push({
          seriesValue,
          anchorPosition: [anchorBase[0] + offset[0], anchorBase[1] + offset[1]],
        });
      }

      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
        ...(deferredStringShape !== undefined ? { deferredStringShape } : {}),
        ...(datumFact !== undefined ? { datumFact } : {}),
      });
    });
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

  const resolvedSharedShape = typeof sharedShape === 'string' ? sharedShape : undefined;
  if (resolvedSharedShape === undefined) {
    for (const item of placed) {
      if (item.deferredStringShape !== undefined && item.node.shape === undefined) {
        item.node.shape = item.deferredStringShape;
      }
    }
  }

  const defaultFill = getUnencodedMarkProperty(mark, 'fill') ?? defaultColor ?? DEFAULT_FILL;
  const defaultStroke = getUnencodedMarkProperty(mark, 'stroke');
  const constantOverrides = buildConstantNodeStyleOverrides(mark).style;
  const styleFor = (fill: IRPaintValue): IRNodeDefault => ({
    ...(resolvedSharedShape !== undefined ? { shape: resolvedSharedShape } : {}),
    style: {
      strokeWidth: defaultStroke === undefined ? 0 : 1,
      ...(typeof fill === 'string' ? { color: fill } : {}),
      fill,
      ...(defaultStroke !== undefined ? { stroke: defaultStroke } : {}),
      ...constantOverrides,
    },
    layout: { padding: 0 },
  });

  const layer = buildNodeMarkScope(placed, {
    colorOf,
    styleFor,
    defaultColor: defaultFill,
    onEmit:
      locationCollector === undefined
        ? undefined
        : item => {
            if (item.datumFact !== undefined) locationCollector.recordDatumFact(item.datumFact);
          },
  });

  return attachMarkLayer(layer, mark, markContext);
};
