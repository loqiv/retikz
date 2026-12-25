import type { IRChild, IRContextualColor, IRNode, IRNodeDefault, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { Position, Vector2 } from '@retikz/math';

import type { MarkChannels } from '../../../contract';
import { getChannelValueEvaluator, getUnencodedMarkProperty } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotPointMark } from '../../../schemas';
import { MarkOrientationAlign, MarkOrientationKind } from '../../../schemas';
import type { CompiledPointMark } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import type { CoreMarkLoweringContext, RenderedDatumFact } from '../types';
import { buildPointGlyphStyle } from './point-glyph';
import {
  attachDatumLabel,
  attachMarkAnchor,
  attachMarkLayer,
  buildColorGroupedScope,
  buildMarkInheritedMeta,
  buildNodeMarkLabels,
  createStaticNodeApplier,
  decorateDatum,
  DEFAULT_FILL,
  mergeDatumEffectiveMeta,
} from './shared';

type TextNodeStaticProperties = Pick<NonNullable<IRPlotPointMark['properties']>, 'padding' | 'opacity' | 'rotate'>;

const ZERO_OFFSET: Vector2 = [0, 0];

/** 组装自由文本节点默认样式（无 shape 边框、零内边距且文字色上提到子 Scope） */
const buildTextNodeStyle = (
  baseColor: string,
  textColor: IRContextualColor | undefined,
  staticProperties: TextNodeStaticProperties,
): IRNodeDefault => {
  const { padding, opacity, rotate } = staticProperties;

  return {
    ...(rotate !== undefined ? { rotate } : {}),
    style: {
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
      color: typeof textColor === 'string' ? textColor : baseColor,
      textColor: textColor ?? baseColor,
      ...(opacity === undefined ? {} : { opacity }),
    },
    layout: {
      padding: padding ?? 0,
    },
  };
};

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
  const authoredFill = mark.properties?.fill;
  const authoredStroke = mark.properties?.stroke;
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
  const offset = ctx?.offset ?? ZERO_OFFSET;
  const markLayerMeta = locationCollector !== undefined ? buildMarkInheritedMeta(mark, ctx) : undefined;

  const evaluateChannelDeliveries = (row: DataRecord | undefined) => {
    if (row === undefined || nodeDeliveries.length === 0) return undefined;
    return nodeDeliveries.map(entry => ({ entry, value: entry.evaluate(row) }));
  };

  const applyChannelDeliveries = (
    node: IRNode,
    deliveries: ReturnType<typeof evaluateChannelDeliveries>,
    row: DataRecord | undefined,
    key: string,
    mappedRoles: ReadonlyArray<number> | null | undefined,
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
        tangent = mappedRoles ? frame.tangentAt?.(orientationRole, mappedRoles) : null;
      } catch (cause) {
        throw new RetikzPlotError(`PointMark orientation role "${orientationRole}" failed for target "${key}"`, {
          cause,
        });
      }
      if (!tangent || !tangent.every(Number.isFinite) || Math.hypot(tangent[0], tangent[1]) === 0) {
        throw new RetikzPlotError(`PointMark orientation role "${orientationRole}" is undefined for target "${key}"`);
      }
      const rotateBase = node.rotate ?? getUnencodedMarkProperty(mark, 'rotate') ?? 0;
      node.rotate =
        (Math.atan2(tangent[1], tangent[0]) * 180) / Math.PI +
        (orientation.align === MarkOrientationAlign.Normal ? 90 : 0) +
        rotateBase;
    }
  };

  const buildRenderedDatumFact = (
    node: IRNode,
    transformedIndex: number | undefined,
  ): RenderedDatumFact | undefined => {
    if (
      locationCollector === undefined ||
      markLayerMeta === undefined ||
      transformedIndex === undefined ||
      markProvenance?.context.datumProvenance !== true ||
      !Array.isArray(node.position)
    ) {
      return undefined;
    }
    return {
      position: [node.position[0] + offset[0], node.position[1] + offset[1]],
      meta: mergeDatumEffectiveMeta(markLayerMeta, node.meta, ctx?.scopeContext),
      ...(node.id === undefined ? {} : { id: node.id }),
      transformedIndex,
      markIndex: compiled.markIndex,
    };
  };

  for (const item of items) {
    const { instance, key, occurrenceIndex, mappedRoles } = item;
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const position: Position = [item.position[0], item.position[1]];

    const lowerRow = (): void => {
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
        applyChannelDeliveries(base, deliveries, row, key, mappedRoles);
        const node =
          row === undefined || transformedIndex === undefined
            ? attachMarkAnchor(base, mark, instance, ctx)
            : attachMarkAnchor(
                decorateDatum(base, { row, transformedIndex, markType: mark.type }, markProvenance),
                mark,
                instance,
                ctx,
              );
        const datumFact = buildRenderedDatumFact(node, transformedIndex);
        placed.push({
          color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
          node,
          ...(datumFact !== undefined ? { datumFact } : {}),
        });
        return;
      }

      const deliveries = evaluateChannelDeliveries(row);
      const base: IRNode = { type: 'node', position };
      const fill = row === undefined ? undefined : (fillOf?.(row) ?? (fillOf !== undefined ? authoredFill : undefined));
      if (fill !== undefined) base.style = { ...base.style, fill };
      const stroke =
        row === undefined ? undefined : (strokeOf?.(row) ?? (strokeOf !== undefined ? authoredStroke : undefined));
      if (stroke !== undefined) base.style = { ...base.style, stroke };
      applyChannelDeliveries(base, deliveries, row, key, mappedRoles);
      const fixedLabels = row === undefined ? buildNodeMarkLabels(mark.properties?.label) : undefined;
      const node =
        row === undefined || transformedIndex === undefined
          ? attachMarkAnchor(
              { ...base, ...(fixedLabels === undefined ? {} : { label: fixedLabels }) },
              mark,
              instance,
              ctx,
            )
          : attachDatumLabel(
              attachMarkAnchor(
                decorateDatum(base, { row, transformedIndex, markType: mark.type }, markProvenance),
                mark,
                instance,
                ctx,
              ),
              mark,
              { row, channels, deliveries: channelDeliveries },
            );
      const datumFact = buildRenderedDatumFact(node, transformedIndex);
      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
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

  const fillConstant = getUnencodedMarkProperty(mark, 'fill');
  const staticGlyphProperties = isText
    ? undefined
    : {
        padding: getUnencodedMarkProperty(mark, 'padding'),
        minimumSize: getUnencodedMarkProperty(mark, 'minimumSize'),
        size: getUnencodedMarkProperty(mark, 'size'),
        stroke: getUnencodedMarkProperty(mark, 'stroke'),
        strokeWidth: getUnencodedMarkProperty(mark, 'strokeWidth'),
        opacity: getUnencodedMarkProperty(mark, 'opacity'),
        rotate: getUnencodedMarkProperty(mark, 'rotate'),
      };
  const buildDefaultNodeStyle =
    staticGlyphProperties !== undefined
      ? (color: string): IRNodeDefault => buildPointGlyphStyle(fillConstant ?? color, staticGlyphProperties)
      : ((): ((color: string) => IRNodeDefault) => {
          const staticTextProperties: TextNodeStaticProperties = {
            padding: getUnencodedMarkProperty(mark, 'padding'),
            opacity: getUnencodedMarkProperty(mark, 'opacity'),
            rotate: getUnencodedMarkProperty(mark, 'rotate'),
          };
          return (color: string): IRNodeDefault => buildTextNodeStyle(color, textColorConstant, staticTextProperties);
        })();
  const emitFact =
    locationCollector === undefined
      ? undefined
      : (item: { datumFact?: RenderedDatumFact }) => {
          if (item.datumFact !== undefined) locationCollector.recordDatumFact(item.datumFact);
        };
  const layer: IRScope = !colorOf
    ? {
        type: 'scope',
        children: placed.map(item => {
          emitFact?.(item);
          return item.node;
        }),
        defaults: {
          node: buildDefaultNodeStyle(
            staticGlyphProperties === undefined && typeof fillConstant === 'string' ? fillConstant : defaultColor,
          ),
        },
      }
    : buildColorGroupedScope(placed, buildDefaultNodeStyle, emitFact);

  return attachMarkLayer(layer, mark, ctx);
};
