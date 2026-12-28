import type { IRChild, IRContextualColor, IRNode, IRNodeDefault, IRPaintValue } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { MarkChannels } from '../../../contract';
import { getChannelValueEvaluator, getUnencodedMarkProperty } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { POINT_DEFAULT_RADIUS } from '../../../providers';
import type { IRPlotPointMark } from '../../../schemas';
import { MarkOrientationAlign, MarkOrientationKind } from '../../../schemas';
import type { CompiledPointMark } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { CoreMarkLoweringContext, RenderedDatumFact } from '../types';
import {
  applyRowFillStroke,
  attachMarkAnchor,
  attachMarkLayer,
  buildMarkInheritedMeta,
  buildNodeMarkLabels,
  buildNodeMarkScope,
  buildRenderedDatumFact,
  createStaticNodeApplier,
  decorateDatum,
  DEFAULT_FILL,
  finalizeDatumNode,
} from './shared';

type PointGlyphStyleSource = Pick<
  NonNullable<IRPlotPointMark['properties']>,
  'padding' | 'minimumSize' | 'size' | 'stroke' | 'strokeWidth' | 'opacity' | 'rotate'
>;

type TextNodeStaticProperties = Pick<NonNullable<IRPlotPointMark['properties']>, 'padding' | 'opacity' | 'rotate'>;

const buildPointGlyphStyle = (fill: IRPaintValue, mark: PointGlyphStyleSource): Omit<IRNodeDefault, 'label'> => {
  const minimumSize = mark.size === undefined ? mark.minimumSize : mark.size * Math.SQRT2;
  return {
    shape: 'circle',
    ...(mark.rotate !== undefined ? { rotate: mark.rotate } : {}),
    style: {
      ...(typeof fill === 'string' ? { color: fill } : {}),
      fill,
      ...(mark.stroke !== undefined ? { stroke: mark.stroke } : {}),
      ...(mark.strokeWidth !== undefined ? { strokeWidth: mark.strokeWidth } : {}),
      ...(mark.opacity !== undefined ? { opacity: mark.opacity } : {}),
    },
    layout: {
      padding: mark.padding ?? 0,
      minimumSize: minimumSize ?? (POINT_DEFAULT_RADIUS * 2) / Math.SQRT2,
    },
  };
};

const buildTextNodeStyle = (
  baseColor: IRPaintValue,
  textColor: IRContextualColor | undefined,
  { padding, opacity, rotate }: TextNodeStaticProperties,
): IRNodeDefault => ({
  ...(rotate !== undefined ? { rotate } : {}),
  style: {
    fill: 'none',
    stroke: 'none',
    strokeWidth: 0,
    ...(typeof textColor === 'string'
      ? { color: textColor }
      : typeof baseColor === 'string'
        ? { color: baseColor }
        : {}),
    textColor: textColor ?? (typeof baseColor === 'string' ? baseColor : DEFAULT_FILL),
    ...(opacity === undefined ? {} : { opacity }),
  },
  layout: { padding: padding ?? 0 },
});

/** 将已编译的点图元下沉为 Core IR 图层 Scope，并正向推送最终定位事实（惰性求切向，缺失文本跳过不触发切向或 writer） */
export const lowerCompiledPointMark = (
  compiled: CompiledPointMark,
  channels: MarkChannels,
  ctx: CoreMarkLoweringContext | undefined,
): IRChild | null => {
  const { mark, frame, orientationRole, items } = compiled;
  const markProvenance = ctx?.provenance;
  const orientation = mark.properties?.orientation;
  const colorOf = getChannelValueEvaluator(channels, 'color');
  const fillOf = mark.encodings.fill !== undefined && !colorOf ? getChannelValueEvaluator(channels, 'fill') : undefined;
  const strokeOf = mark.encodings.stroke !== undefined ? getChannelValueEvaluator(channels, 'stroke') : undefined;
  const authoredColor = mark.properties?.color;
  const paintFallback = {
    fillOf,
    authoredFill: mark.properties?.fill,
    strokeOf,
    authoredStroke: mark.properties?.stroke,
  };
  const defaultColor = authoredColor ?? channels.defaultColor ?? DEFAULT_FILL;
  const isText = mark.encodings.text !== undefined || mark.properties?.text !== undefined;
  const textOf = isText ? channels.text : undefined;
  const textColorConstant = getUnencodedMarkProperty(mark, 'textColor');
  const placed: Array<{ color: string | undefined; node: IRNode; datumFact?: RenderedDatumFact }> = [];
  const staticNodeApplier = createStaticNodeApplier(mark);
  const channelDeliveries = ctx?.deliveries;
  const nodeDeliveries = channelDeliveries?.nodeDeliveries ?? [];
  const diagnostics = ctx?.diagnostics;
  const locationCollector = ctx?.locationCollector;
  const markLayerMeta = locationCollector !== undefined ? buildMarkInheritedMeta(mark, ctx) : undefined;

  const evaluateChannelDeliveries = (row: DataRecord | undefined) =>
    row === undefined || nodeDeliveries.length === 0
      ? undefined
      : nodeDeliveries.map(entry => ({ entry, value: entry.evaluate(row) }));

  const orientationTangentAt =
    orientation?.kind === MarkOrientationKind.Coordinate && orientationRole !== undefined
      ? frame.roles[orientationRole]?.tangentAt
      : undefined;
  const staticRotate = getUnencodedMarkProperty(mark, 'rotate') ?? 0;

  const applyChannelDeliveries = (
    node: IRNode,
    deliveries: ReturnType<typeof evaluateChannelDeliveries>,
    row: DataRecord | undefined,
    key: string,
    mappedValues: ReadonlyArray<number> | null | undefined,
  ): void => {
    staticNodeApplier?.applyBase(node);
    if (deliveries !== undefined && row !== undefined) {
      for (const { entry, value } of deliveries) {
        if (value !== undefined) entry.deliver(node, value, { mark, row });
      }
    }
    staticNodeApplier?.applyDeferredShape?.(node);
    if (orientation?.kind === MarkOrientationKind.Coordinate && orientationRole !== undefined) {
      let tangent;
      try {
        tangent = mappedValues && orientationTangentAt ? orientationTangentAt(mappedValues) : null;
      } catch (cause) {
        throw new RetikzPlotError(`PointMark orientation role "${orientationRole}" failed for target "${key}"`, {
          cause,
        });
      }
      if (
        !tangent ||
        !Number.isFinite(tangent[0]) ||
        !Number.isFinite(tangent[1]) ||
        Math.hypot(tangent[0], tangent[1]) === 0
      ) {
        throw new RetikzPlotError(`PointMark orientation role "${orientationRole}" is undefined for target "${key}"`);
      }
      const rotateBase = node.rotate ?? staticRotate;
      node.rotate =
        (Math.atan2(tangent[1], tangent[0]) * 180) / Math.PI +
        (orientation.align === MarkOrientationAlign.Normal ? 90 : 0) +
        rotateBase;
    }
  };

  for (const item of items) {
    const { instance, key, occurrenceIndex, mappedValues } = item;
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const position: Position = [item.position[0], item.position[1]];

    runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, () => {
      let node: IRNode;
      if (isText) {
        const text = row === undefined ? mark.properties?.text : textOf?.(row);
        const attachedLabel = buildNodeMarkLabels(mark.properties?.label, {
          mark,
          row,
          encodings: mark.encodings.label,
          channels,
          deliveries: channelDeliveries,
        });
        if (text === undefined && attachedLabel === undefined) return;

        const deliveries = evaluateChannelDeliveries(row);
        const base: IRNode = {
          type: 'node',
          position,
          text,
          ...(attachedLabel === undefined ? {} : { label: attachedLabel }),
        };
        applyChannelDeliveries(base, deliveries, row, key, mappedValues);
        node =
          row === undefined || transformedIndex === undefined
            ? attachMarkAnchor(base, mark, instance, ctx)
            : attachMarkAnchor(
                decorateDatum(base, { row, transformedIndex, markType: mark.type }, markProvenance),
                mark,
                instance,
                ctx,
              );
      } else {
        const deliveries = evaluateChannelDeliveries(row);
        const base: IRNode = { type: 'node', position };
        applyRowFillStroke(base, row, paintFallback);
        applyChannelDeliveries(base, deliveries, row, key, mappedValues);
        node = finalizeDatumNode(base, mark, instance, ctx, { channels, deliveries: channelDeliveries });
      }

      const datumFact = Array.isArray(node.position)
        ? buildRenderedDatumFact(node.position, node, transformedIndex, compiled.markIndex, markLayerMeta, ctx)
        : undefined;
      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
        ...(datumFact !== undefined ? { datumFact } : {}),
      });
    });
  }

  if (placed.length === 0) return null;

  const fillConstant = getUnencodedMarkProperty(mark, 'fill');
  const sharedTextProps: TextNodeStaticProperties = {
    padding: getUnencodedMarkProperty(mark, 'padding'),
    opacity: getUnencodedMarkProperty(mark, 'opacity'),
    rotate: getUnencodedMarkProperty(mark, 'rotate'),
  };
  const styleFor: (color: IRPaintValue) => IRNodeDefault = isText
    ? color => buildTextNodeStyle(color, textColorConstant, sharedTextProps)
    : (() => {
        const staticGlyphProps: PointGlyphStyleSource = {
          ...sharedTextProps,
          minimumSize: getUnencodedMarkProperty(mark, 'minimumSize'),
          size: getUnencodedMarkProperty(mark, 'size'),
          stroke: getUnencodedMarkProperty(mark, 'stroke'),
          strokeWidth: getUnencodedMarkProperty(mark, 'strokeWidth'),
        };
        return (color: IRPaintValue): IRNodeDefault => buildPointGlyphStyle(fillConstant ?? color, staticGlyphProps);
      })();

  const layer = buildNodeMarkScope(placed, {
    colorOf,
    styleFor,
    defaultColor: isText && typeof fillConstant === 'string' ? fillConstant : defaultColor,
    onEmit:
      locationCollector === undefined
        ? undefined
        : item => {
            if (item.datumFact !== undefined) locationCollector.recordDatumFact(item.datumFact);
          },
  });

  return attachMarkLayer(layer, mark, ctx);
};
