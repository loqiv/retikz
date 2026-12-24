import type {
  IRAxisScale,
  IRBoxSize,
  IRChild,
  IRGraphicStyle,
  IRNode,
  IRNodeDefault,
  IRPaintValue,
  IRScope,
} from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';

import type {
  CoordinateFrame,
  PlotFieldCollector,
  MarkChannels,
  InputMarkInstance,
  MarkLoweringContext,
} from '../../../contract';
import {
  expandMarkInstances,
  formatMarkInstanceKey,
  getUnencodedMarkProperties,
  getUnencodedMarkProperty,
  isDimensionRole,
  PlotWarningCode,
  runWithDiagnosticRowIndex,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotMark, IRPlotPointMark } from '../../../schemas';
import { PlotMark, PointMarkSchema } from '../../../schemas';
import {
  assertFixedRolesMapped,
  attachDatumLabel,
  attachMarkAnchor,
  attachMarkLayer,
  buildColorGroupedScope,
  buildNodeMarkLabels,
  collectCommonEncodingFields,
  createStaticNodeApplier,
  decorateDatum,
  DEFAULT_FILL,
  getChannelValueResolver,
  getFixedRoleValue,
  mapMarkRoles,
  projectRoleAnchor,
  readRoleValue,
  readRoleValues,
} from '../_shared';
import type { MarkDefinition } from '../types';
import { buildPointGlyphStyle, POINT_DEFAULT_RADIUS } from './point-glyph';

/** 组装自由文本节点默认样式（无 shape 边框、零内边距且文字色上提到子 Scope） */
const buildTextNodeStyle = (textColor: string, mark: IRPlotPointMark): IRNodeDefault => {
  const padding = getUnencodedMarkProperty<NonNullable<IRNodeDefault['layout']>['padding']>(mark, 'padding');
  const opacity = getUnencodedMarkProperty<IRGraphicStyle['opacity']>(mark, 'opacity');
  const rotate = getUnencodedMarkProperty<number>(mark, 'rotate');

  return {
    ...(rotate !== undefined ? { rotate } : {}),
    style: {
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
      color: textColor,
      textColor,
      ...(opacity === undefined ? {} : { opacity }),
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
  const textColorConstant = getUnencodedMarkProperty<string>(mark, 'textColor');
  const dx = mark.properties?.dx ?? 0;
  const dy = mark.properties?.dy ?? 0;
  const placed: Array<{ color: string | undefined; node: IRNode }> = [];
  const staticNodeApplier = createStaticNodeApplier(mark);
  const nodeDeliveries = channels.nodeDeliveries ?? [];

  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;

  for (const instance of expandMarkInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;
    const key = formatMarkInstanceKey(instance);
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
        const offset = node.rotate ?? getUnencodedMarkProperty<number>(mark, 'rotate') ?? 0;
        node.rotate =
          (Math.atan2(tangent[1], tangent[0]) * 180) / Math.PI + (orientation.align === 'normal' ? 90 : 0) + offset;
      }
    };

    if (isText) {
      // 文本 glyph：投影同 point（readRoleValues + projectRoles，坐标系无关）；内容缺失跳过；dx/dy 锚点像素微调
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

  const fillConstant = getUnencodedMarkProperty<IRPaintValue>(mark, 'fill');
  const layer: IRScope = !colorOf
    ? {
        type: 'scope',
        children: placed.map(p => p.node),
        defaults: {
          node: isText
            ? buildTextNodeStyle(
                textColorConstant ?? (typeof fillConstant === 'string' ? fillConstant : defaultColor),
                mark,
              )
            : buildPointGlyphStyle(fillConstant ?? defaultColor, getUnencodedMarkProperties(mark) ?? {}),
        },
      }
    : buildColorGroupedScope(placed, fill =>
        isText
          ? buildTextNodeStyle(textColorConstant ?? fill, mark)
          : buildPointGlyphStyle(fillConstant ?? fill, getUnencodedMarkProperties(mark) ?? {}),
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

/** 计算 Core minimumSize 在任意法向上的保守半径；旋转不会扩大其外接圆 */
const calculateMinimumSizeRadius = (minimumSize: number | IRBoxSize): number => {
  if (typeof minimumSize === 'number') return minimumSize / Math.SQRT2;
  const fallback = minimumSize.default ?? 0;
  return Math.hypot(minimumSize.width ?? fallback, minimumSize.height ?? fallback) / 2;
};

/** 计算 Core axis scale 在任意法向上的保守放大倍数 */
const calculateMaximumAxisScale = (scale: number | IRAxisScale | undefined): number => {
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

    const sizeOf = getChannelValueResolver(channels, 'size');
    const dx = mark.properties?.dx ?? 0;
    const dy = mark.properties?.dy ?? 0;
    const screenOffset: Readonly<Vector2> | undefined = dx === 0 && dy === 0 ? undefined : [dx, dy];

    return expandMarkInstances(instances).flatMap(instance => {
      const row = instance.kind === 'row' ? instance.row : undefined;
      if (roles.some(role => typeof getFixedRoleValue(mark, role) === 'object'))
        throw new RetikzPlotError('Edge positions do not provide data-domain padding');
      const radius =
        (sizeOf === undefined || row === undefined ? undefined : sizeOf(row)) ??
        mark.properties?.size ??
        POINT_DEFAULT_RADIUS;

      return [
        {
          key: formatMarkInstanceKey(instance),
          values: roles.map(role => readRoleValue(mark, role, row)),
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
      expandMarkInstances(instances).map(instance => ({
        key: formatMarkInstanceKey(instance),
        instance,
        roleValues: readRoleValues(mark, instance.kind === 'row' ? instance.row : undefined, frame),
      })),
    normalExtent: (mark, target, unitNormal, channels) => {
      if (mark.encodings.text !== undefined || mark.properties?.text !== undefined) return undefined;

      const row = target.instance.kind === 'row' ? target.instance.row : undefined;
      const sizeOf = getChannelValueResolver(channels, 'size');
      const strokeWidthOf = getChannelValueResolver(channels, 'strokeWidth');
      const size = (row === undefined ? undefined : sizeOf?.(row)) ?? mark.properties?.size;
      const minimumSize = mark.properties?.minimumSize;
      const radius =
        size ?? (minimumSize === undefined ? POINT_DEFAULT_RADIUS : calculateMinimumSizeRadius(minimumSize));
      const scale = mark.properties?.scale;
      const strokeWidth = (row === undefined ? undefined : strokeWidthOf?.(row)) ?? mark.properties?.strokeWidth ?? 0;
      const offsetExtent = Math.abs(
        (mark.properties?.dx ?? 0) * unitNormal[0] + (mark.properties?.dy ?? 0) * unitNormal[1],
      );

      return radius * calculateMaximumAxisScale(scale) + strokeWidth / 2 + offsetExtent;
    },
  },
  lower: lowerPoint,
};
