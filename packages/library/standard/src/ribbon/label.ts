import { resolveColorToken } from '@retikz/core';
import type { CompositeLayoutContext, IRNode, TextBlockMetrics } from '@retikz/core';
import { parseStaticCssColor, pickDefined } from '@retikz/foundation';
import { normalizeDegrees, point, vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import { leftNormal, sampleEdge, sampleSegment, sectionAxis, segmentAt, splitWidth, widthAt } from './geometry';
import type { RibbonGeometry, RibbonOutline } from './geometry';
import type { CanonicalRibbon, RibbonLabel } from './types';

/** 标签只读取已完成的轮廓和骨架，不参与几何与变换中心的计算 */
export type RibbonLabelGeometry = {
  geometry: RibbonGeometry;
  outline: RibbonOutline;
  ribbon: CanonicalRibbon;
};

type LabelFrame = {
  anchor: Position;
  tangent: Vector2;
  radial: Vector2;
  clearance?: Vector2;
};

const labelFrame = ({ geometry, outline, ribbon }: RibbonLabelGeometry, label: RibbonLabel): LabelFrame => {
  const { spine, widths } = geometry;
  const { position } = label;
  if (typeof position === 'string') {
    const start = position === 'start';
    const section = geometry[position];
    const distance = start ? 0 : spine.length;
    const { tangent, point: endpoint } = sampleSegment(segmentAt(spine, distance), distance);
    const { cap } = ribbon[position];
    return {
      anchor: section.supportPoint,
      tangent,
      radial: cap.kind === 'arc' && 'center' in cap ? vector2.sub(endpoint, cap.center) : section.outward,
      clearance: label.placement === 'inside' ? vector2.scale(section.outward, -1) : section.outward,
    };
  }

  const segment =
    typeof position === 'number' ? segmentAt(spine, position * spine.length) : spine.segments[position.segment];
  const distance =
    typeof position === 'number' ? position * spine.length : segment.start + position.offset * segment.model.length;
  const sample = sampleSegment(segment, distance);
  const { tangent } = sample;
  if ('side' in label) {
    const edge = sampleEdge(outline, segment, distance, label.side);
    const clearance = label.side === 'left' ? leftNormal(edge.tangent) : vector2.normal(edge.tangent);
    return { anchor: edge.point, tangent, radial: clearance, clearance };
  }

  const axis = sectionAxis(spine, widths, distance, tangent);
  const { left, right } = splitWidth(widths, widthAt(widths, distance));
  return { anchor: point.along(sample.point, axis, (left - right) / 2), tangent, radial: axis };
};

const labelRotation = ({ rotate, keepUpright }: RibbonLabel, frame: LabelFrame): number => {
  let angle: number;
  switch (rotate) {
    case 'none':
      return 0;
    case 'radial':
      angle = vector2.toAngleDegrees(frame.radial);
      break;
    case 'tangent':
      angle = vector2.toAngleDegrees(frame.tangent);
      break;
    default:
      angle = rotate;
  }
  if (!keepUpright) return angle;
  const degrees = normalizeDegrees(angle);
  if (degrees <= 90) return degrees;
  return degrees < 270 ? degrees - 180 : degrees - 360;
};

/** 按对齐后文本盒最近角点的投影补足净距 */
const labelCenter = (frame: LabelFrame, label: RibbonLabel, size: TextBlockMetrics, rotate: number): Position => {
  const { anchor, clearance } = frame;
  const baseline = vector2.fromAngleDegrees(rotate);
  const shift = label.align === 'middle' ? 0 : label.align === 'start' ? size.width / 2 : -size.width / 2;
  const aligned = point.along(anchor, baseline, shift);
  if (!clearance || !('distance' in label)) return aligned;
  const along = vector2.dot(baseline, clearance);
  const minProjection =
    shift * along -
    (size.width / 2) * Math.abs(along) -
    (size.height / 2) * Math.abs(vector2.cross(baseline, clearance));
  return point.along(aligned, clearance, label.distance - minProjection);
};

const sameStaticColor = (left: string, right: string): boolean => {
  const a = parseStaticCssColor(left);
  const b = parseStaticCssColor(right);
  if (a && b) {
    return (
      Math.abs(a.r - b.r) < 1e-4 &&
      Math.abs(a.g - b.g) < 1e-4 &&
      Math.abs(a.b - b.b) < 1e-4 &&
      Math.abs(a.a - b.a) < 1e-4
    );
  }
  return left.toLowerCase() === right.toLowerCase();
};

/** 正文节点与测量请求共享相同的字体、行高和折行参数 */
export const layoutRibbonLabel = (
  input: RibbonLabelGeometry,
  label: RibbonLabel,
  { measureTextBlock, theme: { tokens } }: Pick<CompositeLayoutContext, 'measureTextBlock' | 'theme'>,
): IRNode => {
  const { text } = label;
  const { color, fill } = input.ribbon.style;
  const contrast =
    label.placement === 'inside' &&
    label.textColor === undefined &&
    typeof fill === 'string' &&
    sameStaticColor(resolveColorToken(fill, tokens, ['style', 'fill']), tokens.color.foreground.primary);
  const flow = pickDefined(label, ['lineHeight', 'maxTextWidth', 'textWrap', 'textOverflow']);
  const size = measureTextBlock({ text, font: label.font, ...flow });
  const frame = labelFrame(input, label);
  const rotate = labelRotation(label, frame);
  return {
    type: 'node',
    text,
    rotate,
    position: labelCenter(frame, label, size, rotate),
    style: {
      ...pickDefined(label, ['font', 'textColor', 'opacity']),
      ...(color === undefined ? {} : { color }),
      ...(contrast ? { textColor: '$color.background.base' } : {}),
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
    },
    layout: { ...flow, ...pickDefined(label, ['textAlign']), padding: 0, margin: 0, minimumSize: 0 },
  };
};
