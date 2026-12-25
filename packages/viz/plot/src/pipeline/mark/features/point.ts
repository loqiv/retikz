import type { IRChild, IRContextualColor, IRNode, IRNodeDefault, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateFrame, InputMarkInstance, MarkChannels } from '../../../contract';
import {
  expandMarkInstances,
  formatMarkInstanceKey,
  getUnencodedMarkProperty,
  PlotWarningCode,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import {
  assertFixedRolesMapped,
  getChannelValueResolver,
  mapMarkRoles,
  projectRoleAnchor,
  readRoleValues,
} from '../../../providers';
import type { IRPlotMark, IRPlotPointMark } from '../../../schemas';
import { MarkOrientationAlign, MarkOrientationKind, PlotMark } from '../../../schemas';
import { isDimensionRole } from '../../../shared';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import {
  attachDatumLabel,
  attachMarkAnchor,
  attachMarkLayer,
  buildColorGroupedScope,
  buildNodeMarkLabels,
  createStaticNodeApplier,
  decorateDatum,
  DEFAULT_FILL,
} from '../_shared';
import type { MarkLoweringContext } from '../types';
import { buildPointGlyphStyle } from './point-glyph';

type TextNodeStaticProperties = Pick<NonNullable<IRPlotPointMark['properties']>, 'padding' | 'opacity' | 'rotate'>;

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

/** 将点图元下沉为 Core IR 图层 Scope（文本或符号节点）；坐标定向缺少所需角色/切向能力或单点无法投影时抛出 `RetikzPlotError` */
export const lowerPointLayer = (
  mark: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx: MarkLoweringContext | undefined,
): IRChild | null => {
  if (mark.type !== PlotMark.Point) return null;

  const markProvenance = ctx?.provenance;
  const orientation = mark.properties?.orientation;
  const orientationRole =
    orientation?.kind === MarkOrientationKind.Coordinate && isDimensionRole(orientation.role)
      ? orientation.role
      : undefined;
  if (orientation?.kind === MarkOrientationKind.Coordinate) {
    if (orientationRole === undefined || !frame.roles.includes(orientationRole)) {
      throw new RetikzPlotError(
        `PointMark orientation role "${orientation.role}" is not supported by coordinate "${frame.type}"`,
      );
    }
    if (!frame.tangentAt || !frame.mapRoles || !frame.projectMappedRoles) {
      throw new RetikzPlotError(
        `PointMark orientation role "${orientation.role}" requires tangentAt and mapped-role projection on coordinate "${frame.type}"`,
      );
    }
  }
  const colorOf = getChannelValueResolver(channels, 'color');
  const fillOf = mark.encodings.fill !== undefined && !colorOf ? getChannelValueResolver(channels, 'fill') : undefined;
  const strokeOf = mark.encodings.stroke !== undefined ? getChannelValueResolver(channels, 'stroke') : undefined;
  const authoredColor = mark.properties?.color;
  const authoredFill = mark.properties?.fill;
  const authoredStroke = mark.properties?.stroke;
  const defaultColor = authoredColor ?? channels.defaultColor ?? DEFAULT_FILL;
  const isText = mark.encodings.text !== undefined || mark.properties?.text !== undefined;
  const textOf = isText ? channels.text : undefined;
  const labelOf = !isText ? channels.labelTexts?.[0] : undefined;
  const textColorConstant = getUnencodedMarkProperty(mark, 'textColor');
  const dx = mark.properties?.dx ?? 0;
  const dy = mark.properties?.dy ?? 0;
  const placed: Array<{ color: string | undefined; node: IRNode }> = [];
  const staticNodeApplier = createStaticNodeApplier(mark);
  const channelDeliveries = ctx?.deliveries;
  const nodeDeliveries = channelDeliveries?.nodeDeliveries ?? [];

  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;

  const evaluateChannelDeliveries = (row: DataRecord | undefined) => {
    if (row === undefined || nodeDeliveries.length === 0) return undefined;
    return nodeDeliveries.map(entry => ({ entry, value: entry.resolver(row) }));
  };

  const applyChannelDeliveries = (
    node: IRNode,
    deliveries: ReturnType<typeof evaluateChannelDeliveries>,
    row: DataRecord | undefined,
    key: string,
  ): void => {
    staticNodeApplier?.applyBase(node);

    if (deliveries !== undefined && row !== undefined) {
      for (const { entry, value } of deliveries) {
        if (value !== undefined) entry.deliver(node, value, { mark, row });
      }
    }
    staticNodeApplier?.applyDeferredShape?.(node);
    if (orientation?.kind === MarkOrientationKind.Coordinate && orientationRole !== undefined) {
      const mapped = ctx?.positions
        ? ctx.positions.targetFor(key)?.mappedRoles
        : mapMarkRoles(mark, readRoleValues(mark, row, frame), frame);
      let tangent;
      try {
        tangent = mapped ? frame.tangentAt?.(orientationRole, mapped) : null;
      } catch (cause) {
        throw new RetikzPlotError(`PointMark orientation role "${orientationRole}" failed for target "${key}"`, {
          cause,
        });
      }
      if (!tangent || !tangent.every(Number.isFinite) || Math.hypot(tangent[0], tangent[1]) === 0) {
        throw new RetikzPlotError(`PointMark orientation role "${orientationRole}" is undefined for target "${key}"`);
      }
      const offset = node.rotate ?? getUnencodedMarkProperty(mark, 'rotate') ?? 0;
      node.rotate =
        (Math.atan2(tangent[1], tangent[0]) * 180) / Math.PI +
        (orientation.align === MarkOrientationAlign.Normal ? 90 : 0) +
        offset;
    }
  };

  for (const instance of expandMarkInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;
    const key = formatMarkInstanceKey(instance);

    // 锚点与 locator 共享同一 role 投影（point → frame.projectRoles），杜绝两套投影漂移
    const point = ctx?.positions ? ctx.positions.positionFor(key) : projectRoleAnchor(mark, row, frame);
    if (!point) {
      if (instance.kind === 'single') throw new RetikzPlotError('Point requires a valid coordinate projection');
      assertFixedRolesMapped(mark, frame);
      if (diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
        diagnostics.report({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'position',
          row,
          rowIndex: occurrenceIndex,
          message: 'Point position field value is missing or unmappable; datum skipped',
        });
      }
      continue;
    }

    const position: Position = dx === 0 && dy === 0 ? point : [point[0] + dx, point[1] + dy];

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
        applyChannelDeliveries(base, deliveries, row, key);
        placed.push({
          color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
          node:
            row === undefined || transformedIndex === undefined
              ? attachMarkAnchor(base, mark, instance, ctx)
              : attachMarkAnchor(
                  decorateDatum(base, { row, transformedIndex, markType: mark.type }, markProvenance),
                  mark,
                  instance,
                  ctx,
                ),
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
      applyChannelDeliveries(base, deliveries, row, key);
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
              { row, labelResolver: labelOf, channels, deliveries: channelDeliveries },
            );
      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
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
  const layer: IRScope = !colorOf
    ? {
        type: 'scope',
        children: placed.map(p => p.node),
        defaults: {
          node: buildDefaultNodeStyle(
            staticGlyphProperties === undefined && typeof fillConstant === 'string' ? fillConstant : defaultColor,
          ),
        },
      }
    : buildColorGroupedScope(placed, buildDefaultNodeStyle);

  return attachMarkLayer(layer, mark, ctx);
};
