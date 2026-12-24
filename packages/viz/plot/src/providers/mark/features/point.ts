import type { IRPaintValue, IRAxisScale, IRBoxSize, IRChild, IRNode, IRNodeDefault, IRScope } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';

import type {
  CoordinateFrame,
  PlotFieldCollector,
  MarkChannels,
  InputMarkInstance,
  MarkLoweringContext,
} from '../../../contract';
import {
  authoredMarkProperty,
  isDimensionRole,
  markProperty,
  unencodedMarkProperties,
  markInstances,
  markInstanceKey,
  PlotWarningCode,
  runWithDiagnosticRowIndex,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotMark, IRPlotPointMark } from '../../../schemas';
import { PlotMark, PointMarkSchema } from '../../../schemas';
import {
  assertFixedRolesMapped,
  attachMarkAnchor,
  attachDatumLabel,
  attachMarkLayer,
  channelValueOf,
  collectCommonEncodingFields,
  colorGroupedScope,
  createStaticNodeApplier,
  decorateDatum,
  DEFAULT_FILL,
  roleAnchor,
  roleValues,
  mapMarkRoles,
  roleValue,
  fixedRoleValue,
  buildNodeMarkLabels,
} from '../_shared';
import type { MarkDefinition } from '../types';
import { pointGlyphStyle, POINT_DEFAULT_RADIUS } from './point-glyph';

/** 自由文本 node 样式（无 shape 边框：padding0 + 无描边 + textColor 上提到子 Scope；色走文本而非 fill） */
const textStyle = (textColor: string, mark: IRPlotPointMark): IRNodeDefault => {
  const padding = markProperty<NonNullable<IRNodeDefault['layout']>['padding']>(mark, 'padding');
  const opacity = Object.fromEntries(
    (['opacity', 'fillOpacity', 'strokeOpacity'] as const).flatMap((target, index) => {
      const value = markProperty<number>(mark, target);
      return value === undefined ? [] : [[['overall', 'fill', 'stroke'][index], value]];
    }),
  );
  const rotate = markProperty<number>(mark, 'rotate');

  return {
    ...(rotate !== undefined ? { rotate } : {}),
    style: {
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
      color: textColor,
      textColor,
      ...(Object.keys(opacity).length === 0 ? {} : { opacity }),
    },
    layout: {
      padding: padding ?? 0,
    },
  };
};

/** 将点图元下沉为 Core IR 图层 Scope（文本或符号节点）；坐标定向缺少所需角色/切向能力或单点无法投影时抛出 `RetikzPlotError` */
const lowerPoint = (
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
    orientation?.kind === 'coordinate' && isDimensionRole(orientation.role) ? orientation.role : undefined;
  if (orientation?.kind === 'coordinate') {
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
  const colorOf = channelValueOf(channels, 'color');
  const fillOf = mark.encodings.fill !== undefined && !colorOf ? channelValueOf(channels, 'fill') : undefined;
  const strokeOf = mark.encodings.stroke !== undefined ? channelValueOf(channels, 'stroke') : undefined;
  const authoredColor = authoredMarkProperty<string>(mark, 'color');
  const authoredFill = authoredMarkProperty<IRPaintValue>(mark, 'fill');
  const authoredStroke = authoredMarkProperty<IRPaintValue>(mark, 'stroke');
  const defaultColor = authoredColor ?? channels.defaultColor ?? DEFAULT_FILL;
  const isText = mark.encodings.text !== undefined || mark.properties?.text !== undefined;
  const textOf = isText ? channels.text : undefined;
  const labelOf = !isText ? channels.labelTexts?.[0] : undefined;
  const textColorConstant = markProperty<string>(mark, 'textColor');
  const dx = mark.properties?.dx ?? 0;
  const dy = mark.properties?.dy ?? 0;
  const placed: Array<{ color: string | undefined; node: IRNode }> = [];
  const staticNodeApplier = createStaticNodeApplier(mark);
  const nodeDeliveries = channels.nodeDeliveries ?? [];

  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;

  for (const instance of markInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;
    const key = markInstanceKey(instance);
    const evaluateChannelDeliveries = () => {
      if (row === undefined || nodeDeliveries.length === 0) return undefined;
      return nodeDeliveries.map(entry => ({ entry, value: entry.resolver(row) }));
    };

    const applyChannelDeliveries = (node: IRNode, deliveries: ReturnType<typeof evaluateChannelDeliveries>): void => {
      staticNodeApplier?.applyBase(node);

      if (deliveries !== undefined && row !== undefined) {
        for (const { entry, value } of deliveries) {
          if (value !== undefined) entry.deliver(node, value, { mark, row });
        }
      }
      staticNodeApplier?.applyDeferredShape?.(node);
      if (orientation?.kind === 'coordinate' && orientationRole !== undefined) {
        const mapped = ctx?.positions
          ? ctx.positions.targetFor(key)?.mappedRoles
          : mapMarkRoles(mark, roleValues(mark, row, frame), frame);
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
        const offset = node.rotate ?? markProperty<number>(mark, 'rotate') ?? 0;
        node.rotate =
          (Math.atan2(tangent[1], tangent[0]) * 180) / Math.PI + (orientation.align === 'normal' ? 90 : 0) + offset;
      }
    };

    if (isText) {
      // 文本 glyph：投影同 point（roleValues + projectRoles，坐标系无关）；内容缺失跳过；dx/dy 锚点像素微调
      const point = ctx?.positions ? ctx.positions.positionFor(key) : roleAnchor(mark, row, frame);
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

      const lowerTextRow = (): void => {
        const text = row === undefined ? mark.properties?.text : textOf?.(row);
        const attachedLabel = buildNodeMarkLabels(mark.properties?.label, {
          mark,
          row,
          encodings: mark.encodings.label,
          channels,
        });
        if (text === undefined && attachedLabel === undefined) return;

        const deliveries = evaluateChannelDeliveries();
        const position: Position = dx === 0 && dy === 0 ? point : [point[0] + dx, point[1] + dy];
        const base: IRNode = {
          type: 'node',
          position,
          text,
          ...(attachedLabel === undefined ? {} : { label: attachedLabel }),
        };
        applyChannelDeliveries(base, deliveries);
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
      };
      if (occurrenceIndex !== undefined && diagnostics !== undefined) {
        runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, lowerTextRow);
      } else {
        lowerTextRow();
      }
      continue;
    }

    // 散点 glyph：锚点与 locator 共享同一 role 投影（point → frame.projectRoles），杜绝两套投影漂移
    const point = ctx?.positions ? ctx.positions.positionFor(key) : roleAnchor(mark, row, frame);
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

    const lowerGlyphRow = (): void => {
      const deliveries = evaluateChannelDeliveries();

      const position: Position = dx === 0 && dy === 0 ? point : [point[0] + dx, point[1] + dy];
      const base: IRNode = { type: 'node', position };
      const fill = row === undefined ? undefined : (fillOf?.(row) ?? (fillOf !== undefined ? authoredFill : undefined));
      if (fill !== undefined) base.style = { ...base.style, fill };
      const stroke =
        row === undefined ? undefined : (strokeOf?.(row) ?? (strokeOf !== undefined ? authoredStroke : undefined));
      if (stroke !== undefined) base.style = { ...base.style, stroke };
      applyChannelDeliveries(base, deliveries);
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
              row,
              labelOf,
              channels,
            );
      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
      });
    };
    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, lowerGlyphRow);
    } else {
      lowerGlyphRow();
    }
  }

  if (placed.length === 0) return null;

  const fillConstant = markProperty<IRPaintValue>(mark, 'fill');
  const layer: IRScope = !colorOf
    ? {
        type: 'scope',
        children: placed.map(p => p.node),
        defaults: {
          node: isText
            ? textStyle(textColorConstant ?? (typeof fillConstant === 'string' ? fillConstant : defaultColor), mark)
            : pointGlyphStyle(fillConstant ?? defaultColor, unencodedMarkProperties(mark) ?? {}),
        },
      }
    : colorGroupedScope(placed, fill =>
        isText
          ? textStyle(textColorConstant ?? fill, mark)
          : pointGlyphStyle(fillConstant ?? fill, unencodedMarkProperties(mark) ?? {}),
      );

  return attachMarkLayer(layer, mark, ctx);
};

/** 收集 point mark 独有的 mark-level 通道字段 */
const collectPointChannelFields = (mark: IRPlotPointMark, fields: PlotFieldCollector): void => {
  fields.addChannel(mark.encodings.color);
  fields.addChannel(mark.encodings.fill);
  fields.addChannel(mark.encodings.stroke);
  fields.addChannel(mark.encodings.text);
};

/** Core minimumSize 在任意法向上的保守半径；旋转不会扩大其外接圆 */
const minimumSizeRadiusOf = (minimumSize: number | IRBoxSize): number => {
  if (typeof minimumSize === 'number') return minimumSize / Math.SQRT2;
  const fallback = minimumSize.default ?? 0;
  return Math.hypot(minimumSize.width ?? fallback, minimumSize.height ?? fallback) / 2;
};

/** Core axis scale 在任意法向上的保守放大倍数 */
const maximumScaleOf = (scale: number | IRAxisScale | undefined): number => {
  if (scale === undefined) return 1;
  if (typeof scale === 'number') return Math.abs(scale);

  const fallback = scale.default ?? 1;

  return Math.max(Math.abs(scale.x ?? fallback), Math.abs(scale.y ?? fallback));
};

/** 内置 point mark definition */
export const pointMarkDefinition: MarkDefinition<IRPlotPointMark> = {
  schema: PointMarkSchema,
  domainPadding: (mark, instances, roles, channels) => {
    if (mark.encodings.text !== undefined || mark.properties?.text !== undefined)
      throw new RetikzPlotError('Text points do not provide size-only domain padding');

    const sizeOf = channelValueOf(channels, 'size');
    const dx = mark.properties?.dx ?? 0;
    const dy = mark.properties?.dy ?? 0;
    const screenOffset: Readonly<Vector2> | undefined = dx === 0 && dy === 0 ? undefined : [dx, dy];

    return markInstances(instances).flatMap(instance => {
      const row = instance.kind === 'row' ? instance.row : undefined;
      if (roles.some(role => typeof fixedRoleValue(mark, role) === 'object'))
        throw new RetikzPlotError('Edge positions do not provide data-domain padding');
      const radius =
        (sizeOf === undefined || row === undefined ? undefined : sizeOf(row)) ??
        mark.properties?.size ??
        POINT_DEFAULT_RADIUS;

      return [
        {
          key: markInstanceKey(instance),
          values: roles.map(role => roleValue(mark, role, row)),
          extent: roles.map(() => radius),
          ...(screenOffset === undefined ? {} : { screenOffset }),
        },
      ];
    });
  },
  host: 'node',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectCommonEncodingFields(mark, fields);
    collectPointChannelFields(mark, fields);
  },
  placement: {
    targets: (mark, instances, frame) =>
      markInstances(instances).map(instance => ({
        key: markInstanceKey(instance),
        instance,
        roleValues: roleValues(mark, instance.kind === 'row' ? instance.row : undefined, frame),
      })),
    normalExtent: (mark, target, unitNormal, channels) => {
      if (mark.encodings.text !== undefined || mark.properties?.text !== undefined) return undefined;

      const row = target.instance.kind === 'row' ? target.instance.row : undefined;
      const sizeOf = channelValueOf(channels, 'size');
      const strokeWidthOf = channelValueOf(channels, 'strokeWidth');
      const size = (row === undefined ? undefined : sizeOf?.(row)) ?? authoredMarkProperty<number>(mark, 'size');
      const minimumSize = authoredMarkProperty<number | IRBoxSize>(mark, 'minimumSize');
      const radius = size ?? (minimumSize === undefined ? POINT_DEFAULT_RADIUS : minimumSizeRadiusOf(minimumSize));
      const scale = authoredMarkProperty<number | IRAxisScale>(mark, 'scale');
      const strokeWidth =
        (row === undefined ? undefined : strokeWidthOf?.(row)) ??
        authoredMarkProperty<number>(mark, 'strokeWidth') ??
        0;
      const offsetExtent = Math.abs(
        (mark.properties?.dx ?? 0) * unitNormal[0] + (mark.properties?.dy ?? 0) * unitNormal[1],
      );

      return radius * maximumScaleOf(scale) + strokeWidth / 2 + offsetExtent;
    },
  },
  lower: lowerPoint,
};
