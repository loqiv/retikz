import type { CssColorValue, IRNode, IRNodeDefault, IRPaintValue } from '@retikz/core';

import { getUnencodedMarkProperty } from '../../../resolve';
import { PlotMark } from '../../../schemas';
import {
  evaluateBuiltinNodeChannelValues,
  selectActiveBuiltinNodeWriters,
  writeBuiltinNodeChannelValues,
} from './builtin-channels';
import type { MarkLowerEmittedEntry, ReplaceMarkLowerDefinition } from './contract';
import { defineMarkLower } from './contract';
import {
  applyItemFillStroke,
  buildCellGeometryNode,
  buildConstantNodeStyleOverrides,
  buildNodeMarkLabels,
  buildNodeMarkOutput,
  createStaticNodeApplier,
  DEFAULT_FILL,
} from './shared';

type PlacedCellEntry = {
  color: CssColorValue | undefined;
  node: IRNode;
  deferredStringShape?: string;
  entry: MarkLowerEmittedEntry;
};

/** 内置区间图元（`'interval'`）一等公民下沉定义（零二次单元投影，共用统一结构化输出协议） */
export const intervalMarkLowerDefinition: ReplaceMarkLowerDefinition<typeof PlotMark.Interval> = defineMarkLower({
  name: PlotMark.Interval,
  mode: 'replace',
  mark: PlotMark.Interval,
  lower: ctx => {
    const { mark, compiled } = ctx;
    const { locationSource, items } = compiled;
    const hasColorEncoding = mark.encodings?.color !== undefined;
    const authoredColor = mark.properties?.color;
    const defaultColor = authoredColor ?? ctx.defaultColor;
    const paintOptions = {
      hasFillEncoding: mark.encodings?.fill !== undefined && !hasColorEncoding,
      authoredFill: mark.properties?.fill,
      hasStrokeEncoding: mark.encodings?.stroke !== undefined,
      authoredStroke: mark.properties?.stroke,
    };
    const staticCellApplier = createStaticNodeApplier(mark);
    const activeNodeWriters = selectActiveBuiltinNodeWriters(mark);
    const placed: Array<PlacedCellEntry> = [];
    let sharedShape: string | null | undefined;

    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      const { instance, geometry } = items[itemIndex];
      const deferredStringShape = typeof geometry.shape === 'string' ? geometry.shape : undefined;
      const cellNode = buildCellGeometryNode(geometry, { omitStringShape: true });

      applyItemFillStroke(cellNode, itemIndex, ctx, paintOptions);
      if (instance.kind === 'row') {
        staticCellApplier?.applyBase(cellNode);
        const evaluatedChannels = evaluateBuiltinNodeChannelValues(itemIndex, ctx, activeNodeWriters);
        writeBuiltinNodeChannelValues(cellNode, evaluatedChannels, ctx.mergeGraphicStyle);
        staticCellApplier?.applyDeferredShape?.(cellNode);
      } else {
        staticCellApplier?.applyBase(cellNode);
        staticCellApplier?.applyDeferredShape?.(cellNode);
      }

      const candidateShape = cellNode.shape !== undefined ? null : (deferredStringShape ?? null);
      if (sharedShape === undefined) sharedShape = candidateShape;
      else if (sharedShape !== candidateShape) sharedShape = null;

      const builtLabels = buildNodeMarkLabels(mark.properties?.label, itemIndex, ctx);
      if (builtLabels !== undefined) cellNode.label = builtLabels.value;

      const color =
        instance.kind === 'row' && hasColorEncoding
          ? ((ctx.readItemChannel(itemIndex, 'color') as CssColorValue | undefined) ?? authoredColor)
          : undefined;

      const locatorPosition = locationSource === 'projectCell' ? (geometry.anchor ?? geometry.position) : undefined;

      placed.push({
        color,
        node: cellNode,
        ...(deferredStringShape !== undefined ? { deferredStringShape } : {}),
        entry: {
          itemIndex,
          children: cellNode,
          ...(builtLabels === undefined ? {} : { labels: builtLabels.labels }),
          ...(locatorPosition === undefined ? {} : { locatorPosition }),
        },
      });
    }

    if (placed.length === 0) return null;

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

    return buildNodeMarkOutput(placed, {
      hasColorEncoding,
      styleFor,
      defaultColor: defaultFill,
    });
  },
});
