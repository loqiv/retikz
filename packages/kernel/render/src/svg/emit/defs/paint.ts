import type { CompiledPatternTile, IRPaint, PaintResource, ScenePrimitive } from '@retikz/core';
import type { ParsedCssColor } from '@retikz/foundation';
import { parseStaticCssColor } from '@retikz/foundation';
import { clamp, DEFAULT_EPSILON, pointAtArcAngle } from '@retikz/math';
import type { Position } from '@retikz/math';

import { gradientLineFromAngle } from '../../../_shared';
import { compactSvgAttrs, hasCssVar, withStyle } from '../_shared';
import type { SvgNode } from '../_shared';
import { buildPrimitiveNode, buildTransform } from '../primitives';

/** 图片适配模式到 SVG `preserveAspectRatio` 属性值的映射表 */
const IMAGE_FIT_TO_PAR = {
  fill: 'none',
  contain: 'xMidYMid meet',
  cover: 'xMidYMid slice',
} as const;

const CONIC_SEGMENTS = 360;

const CONIC_SEGMENT_OVERLAP_DEG = 0.25;

type GradientStop = { offset: number; color: string; opacity?: number };

type ParsedGradientStop = GradientStop & { rgb: ParsedCssColor | null };
/** 将渐变色标列表按 `offset` 升序排列并转换为 `<stop>` 节点数组；含 CSS 变量的颜色写入内联样式 */
const buildStops = (stops: ReadonlyArray<GradientStop>): Array<SvgNode> =>
  [...stops]
    .sort((a, b) => a.offset - b.offset)
    .map(s => {
      const colorUsesVar = hasCssVar(s.color);
      return withStyle(
        {
          tag: 'stop',
          attrs: compactSvgAttrs({
            offset: s.offset,
            'stop-color': colorUsesVar ? undefined : s.color,
            'stop-opacity': s.opacity,
          }),
        },
        colorUsesVar ? { 'stop-color': s.color } : undefined,
      );
    });

const padGradientStops = (stops: ReadonlyArray<GradientStop>): Array<GradientStop> => {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  if (sorted.length === 0)
    return [
      { offset: 0, color: 'transparent' },
      { offset: 1, color: 'transparent' },
    ];

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const out: Array<GradientStop> = first.offset > 0 ? [{ ...first, offset: 0 }, ...sorted] : sorted;

  return last.offset < 1 ? [...out, { ...last, offset: 1 }] : out;
};

const interpolateParsedStops = (
  left: ParsedGradientStop,
  right: ParsedGradientStop,
  offset: number,
): { color: string; opacity?: number } => {
  const span = right.offset - left.offset;
  const localT = span <= DEFAULT_EPSILON ? 0 : (offset - left.offset) / span;
  const leftRgb = left.rgb;
  const rightRgb = right.rgb;
  const opacity =
    left.opacity === undefined && right.opacity === undefined
      ? undefined
      : (left.opacity ?? 1) + ((right.opacity ?? 1) - (left.opacity ?? 1)) * localT;
  if (!leftRgb || !rightRgb) return { color: localT < 0.5 ? left.color : right.color, opacity };

  const leftWeight = leftRgb.a * (left.opacity ?? 1) * (1 - localT);
  const rightWeight = rightRgb.a * (right.opacity ?? 1) * localT;
  const alpha = leftWeight + rightWeight;
  const channel = (key: 'r' | 'g' | 'b'): string =>
    Math.round(alpha === 0 ? 0 : (255 * (leftRgb[key] * leftWeight + rightRgb[key] * rightWeight)) / alpha)
      .toString(16)
      .padStart(2, '0');
  return {
    color: `#${channel('r')}${channel('g')}${channel('b')}`,
    opacity: alpha === 1 ? opacity : alpha,
  };
};

const buildConicGradient = (
  spec: Extract<IRPaint, { kind: 'conicGradient' }>,
  id: string,
  onWarn?: (message: string) => void,
): SvgNode => {
  const center: Position = spec.center ?? [0.5, 0.5];
  const [cx, cy] = center;
  const radius =
    Math.max(Math.hypot(cx, cy), Math.hypot(1 - cx, cy), Math.hypot(cx, 1 - cy), Math.hypot(1 - cx, 1 - cy)) * 1.02;
  const stops: Array<ParsedGradientStop> = padGradientStops(spec.stops).map(stop => ({
    ...stop,
    rgb: parseStaticCssColor(stop.color),
  }));
  const dynamicStop = stops.find(stop => stop.rgb === null);
  if (dynamicStop !== undefined) {
    const message = `SVG conic gradient "${id}" contains dynamic or non-static stop color "${dynamicStop.color}"; falling back to stepped segments without interpolation.`;
    if (onWarn !== undefined) onWarn(message);
    else if (__DEV__) console.warn(`[retikz/svg] ${message}`);
  }
  const startAngle = spec.angle ?? 0;
  const children: Array<SvgNode> = new Array<SvgNode>(CONIC_SEGMENTS);
  let stopIndex = 0;

  for (let i = 0; i < CONIC_SEGMENTS; i += 1) {
    const t0 = i / CONIC_SEGMENTS;
    const t1 = (i + 1) / CONIC_SEGMENTS;
    const [x0, y0] = pointAtArcAngle(center, radius, startAngle + t0 * 360 - CONIC_SEGMENT_OVERLAP_DEG);
    const [x1, y1] = pointAtArcAngle(center, radius, startAngle + t1 * 360 + CONIC_SEGMENT_OVERLAP_DEG);
    const offset = clamp((t0 + t1) / 2, 0, 1);
    while (stopIndex < stops.length - 2 && offset > stops[stopIndex + 1].offset) stopIndex += 1;
    const sample = interpolateParsedStops(stops[stopIndex], stops[stopIndex + 1], offset);
    children[i] = {
      tag: 'path',
      attrs: compactSvgAttrs({
        d: `M ${cx} ${cy} L ${x0} ${y0} L ${x1} ${y1} Z`,
        fill: sample.color,
        'fill-opacity': sample.opacity,
      }),
    };
  }

  return {
    tag: 'pattern',
    attrs: {
      id,
      width: 1,
      height: 1,
      patternUnits: 'objectBoundingBox',
      patternContentUnits: 'objectBoundingBox',
      viewBox: '0 0 1 1',
      preserveAspectRatio: 'none',
    },
    children,
  };
};

/** 将已解析 pattern tile 物化为 `userSpaceOnUse` 的 `<pattern>` 节点（含尺寸、唯一底色与可选旋转），并复用 `emitPrimitive` 物化 `tile.motif` */
const buildPatternTile = (
  tile: CompiledPatternTile,
  id: string,
  emitPrimitive: (primitive: ScenePrimitive) => SvgNode,
): SvgNode => ({
  tag: 'pattern',
  attrs: compactSvgAttrs({
    id,
    width: tile.size,
    height: tile.size,
    patternUnits: 'userSpaceOnUse',
    patternTransform: tile.rotation ? buildTransform([{ kind: 'rotate', degrees: tile.rotation }]) : undefined,
  }),
  children: [
    ...(tile.background === undefined
      ? []
      : [emitPrimitive({ type: 'rect', x: 0, y: 0, width: tile.size, height: tile.size, fill: tile.background })]),
    ...tile.motif.map(prim => emitPrimitive(prim)),
  ],
});

/** 将填充资源构建为对应的 SVG 渐变或图案定义节点；渐变与图片使用对象包围盒坐标，图案瓦片使用用户坐标 */
export const buildPaintDefinition = (
  resource: PaintResource,
  id: string,
  emitPrimitive: (primitive: ScenePrimitive) => SvgNode = primitive => buildPrimitiveNode(primitive),
  onWarn?: (message: string) => void,
): SvgNode => {
  if ('tile' in resource) return buildPatternTile(resource.tile, id, emitPrimitive);
  const spec = resource.spec;

  switch (spec.kind) {
    case 'linearGradient': {
      const gradientLine = gradientLineFromAngle(spec.angle);
      return {
        tag: 'linearGradient',
        attrs: {
          id,
          x1: gradientLine.x1,
          y1: gradientLine.y1,
          x2: gradientLine.x2,
          y2: gradientLine.y2,
        },
        children: buildStops(spec.stops),
      };
    }
    case 'radialGradient': {
      const [cx, cy] = spec.center ?? [0.5, 0.5];
      return {
        tag: 'radialGradient',
        attrs: { id, cx, cy, r: spec.radius ?? 0.5 },
        children: buildStops(spec.stops),
      };
    }
    case 'conicGradient':
      return buildConicGradient(spec, id, onWarn);
    case 'image':
      return {
        tag: 'pattern',
        attrs: { id, width: 1, height: 1, patternContentUnits: 'objectBoundingBox' },
        children: [
          {
            tag: 'image',
            attrs: {
              href: spec.href,
              width: 1,
              height: 1,
              preserveAspectRatio: IMAGE_FIT_TO_PAR[spec.fit ?? 'cover'],
            },
          },
        ],
      };
  }
};
