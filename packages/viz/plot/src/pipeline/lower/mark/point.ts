import type { CssColorValue, IRNode, IRNodeDefault, IRNodeStyle, IRPaintValue } from '@retikz/core';
import type { Position } from '@retikz/math';

import { RetikzPlotError } from '../../../error';
import { POINT_DEFAULT_RADIUS } from '../../../providers';
import { getUnencodedMarkProperty } from '../../../resolve';
import type { IRPlotPointMark } from '../../../schemas';
import { MarkOrientationAlign, MarkOrientationKind, PlotMark } from '../../../schemas';
import {
  evaluateBuiltinNodeChannelValues,
  selectActiveBuiltinNodeWriters,
  writeBuiltinNodeChannelValues,
} from './builtin-channels';
import type { MarkLowerEmittedEntry, ReplaceMarkLowerDefinition } from './contract';
import { defineMarkLower } from './contract';
import {
  applyItemFillStroke,
  buildNodeMarkLabels,
  buildNodeMarkOutput,
  createStaticNodeApplier,
  DEFAULT_FILL,
} from './shared';

type PointGlyphStyleSource = Pick<
  NonNullable<IRPlotPointMark['properties']>,
  'padding' | 'minimumSize' | 'size' | 'stroke' | 'strokeWidth' | 'opacity' | 'rotate'
> & {
  /** 是否按数据行编码 stroke；为 true 时不在图层默认中写入 stroke */
  hasStrokeEncoding: boolean;
};

type TextNodeStaticProperties = Pick<NonNullable<IRPlotPointMark['properties']>, 'padding' | 'opacity' | 'rotate'>;

const buildPointGlyphStyle = (fill: IRPaintValue, mark: PointGlyphStyleSource): Omit<IRNodeDefault, 'label'> => {
  const minimumSize = mark.size === undefined ? mark.minimumSize : mark.size * Math.SQRT2;
  return {
    shape: 'circle',
    ...(mark.rotate !== undefined ? { rotate: mark.rotate } : {}),
    style: {
      ...(typeof fill === 'string' ? { color: fill } : {}),
      fill,
      ...(mark.stroke !== undefined
        ? { stroke: mark.stroke }
        : !mark.hasStrokeEncoding && typeof fill === 'string' && fill !== 'none'
          ? { stroke: fill }
          : {}),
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
  textColor: IRNodeStyle['textColor'],
  { padding, opacity, rotate }: TextNodeStaticProperties,
): IRNodeDefault => ({
  ...(rotate !== undefined ? { rotate } : {}),
  style: {
    fill: 'none',
    stroke: 'none',
    strokeWidth: 0,
    ...(typeof textColor === 'string' && textColor !== 'contrast'
      ? { color: textColor }
      : typeof baseColor === 'string' && baseColor !== 'none'
        ? { color: baseColor }
        : {}),
    textColor: textColor ?? (typeof baseColor === 'string' && baseColor !== 'none' ? baseColor : DEFAULT_FILL),
    ...(opacity === undefined ? {} : { opacity }),
  },
  layout: { padding: padding ?? 0 },
});

/** 内置点图元（`'point'`）一等公民下沉定义（与外部 `replace` 定义共用同一结构化输出协议） */
export const pointMarkLowerDefinition: ReplaceMarkLowerDefinition<typeof PlotMark.Point> = defineMarkLower({
  name: PlotMark.Point,
  mode: 'replace',
  mark: PlotMark.Point,
  lower: ctx => {
    const { mark, frame, compiled } = ctx;
    const { orientationRole, items } = compiled;
    const orientation = mark.properties?.orientation;
    const hasColorEncoding = mark.encodings.color !== undefined;
    const authoredColor = mark.properties?.color;
    const paintOptions = {
      hasFillEncoding: mark.encodings.fill !== undefined && !hasColorEncoding,
      authoredFill: mark.properties?.fill,
      hasStrokeEncoding: mark.encodings.stroke !== undefined,
      authoredStroke: mark.properties?.stroke,
    };
    const defaultColor = authoredColor ?? ctx.defaultColor ?? DEFAULT_FILL;
    const isText = mark.encodings.text !== undefined || mark.properties?.text !== undefined;
    const textColorConstant = getUnencodedMarkProperty(mark, 'textColor');
    const staticNodeApplier = createStaticNodeApplier(mark);
    const activeNodeWriters = selectActiveBuiltinNodeWriters(mark);
    const orientationTangentAt =
      orientation?.kind === MarkOrientationKind.Coordinate && orientationRole !== undefined
        ? frame.roles[orientationRole]?.tangentAt
        : undefined;
    const staticRotate = getUnencodedMarkProperty(mark, 'rotate') ?? 0;

    const applyNodeStylesAndOrientation = (
      node: IRNode,
      evaluatedChannels: ReturnType<typeof evaluateBuiltinNodeChannelValues>,
      key: string,
      mappedValues: ReadonlyArray<number> | null | undefined,
    ): void => {
      staticNodeApplier?.applyBase(node);
      writeBuiltinNodeChannelValues(node, evaluatedChannels, ctx.mergeGraphicStyle);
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

    const placed: Array<Readonly<{ color: CssColorValue | undefined; entry: MarkLowerEmittedEntry }>> = [];

    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      const item = items[itemIndex];
      const position: Position = [item.position[0], item.position[1]];
      let node: IRNode;
      let builtLabels: ReturnType<typeof buildNodeMarkLabels>;

      if (isText) {
        const text = ctx.readItemText(itemIndex);
        builtLabels = buildNodeMarkLabels(mark.properties?.label, itemIndex, ctx);
        if (text === undefined && builtLabels === undefined) continue;

        const evaluatedChannels = evaluateBuiltinNodeChannelValues(itemIndex, ctx, activeNodeWriters);
        node = {
          type: 'node',
          position,
          text,
          ...(builtLabels === undefined ? {} : { label: builtLabels.value }),
        };
        applyNodeStylesAndOrientation(node, evaluatedChannels, item.key, item.mappedValues);
      } else {
        const evaluatedChannels = evaluateBuiltinNodeChannelValues(itemIndex, ctx, activeNodeWriters);
        node = { type: 'node', position };
        applyItemFillStroke(node, itemIndex, ctx, paintOptions);
        applyNodeStylesAndOrientation(node, evaluatedChannels, item.key, item.mappedValues);
        builtLabels = buildNodeMarkLabels(mark.properties?.label, itemIndex, ctx);
        if (builtLabels !== undefined) node.label = builtLabels.value;
      }

      const color =
        item.instance.kind === 'row' && hasColorEncoding
          ? ((ctx.readItemChannel(itemIndex, 'color') as CssColorValue | undefined) ?? authoredColor)
          : undefined;

      placed.push({
        color,
        entry: {
          itemIndex,
          children: node,
          ...(builtLabels === undefined ? {} : { labels: builtLabels.labels }),
        },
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
            hasStrokeEncoding: mark.encodings.stroke !== undefined,
          };
          return (color: IRPaintValue): IRNodeDefault => buildPointGlyphStyle(fillConstant ?? color, staticGlyphProps);
        })();

    return buildNodeMarkOutput(placed, {
      hasColorEncoding,
      styleFor,
      defaultColor: isText && typeof fillConstant === 'string' ? fillConstant : defaultColor,
    });
  },
});
