import type { CssColorValue, IRPath, IRStep, IRPatternPaint } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

/** 生成闭合矩形轮廓所需的移动与矩形路径步骤 */
const rectangleSteps = ({ x, y, width, height }: BoundsRect): Array<IRStep> => [
  { type: 'step', kind: 'move', to: [x, y] },
  { type: 'step', kind: 'rectangle', from: [x, y], to: [x + width, y + height] },
];

/** 根据局部矩形生成虚线边框辅助路径，指定旋转角度时额外叠加斜线图案填充 */
export const guideFrame = (rect: BoundsRect, color: CssColorValue, rotation?: number): IRPath => {
  const fill: IRPatternPaint | undefined =
    rotation === undefined ? undefined : { kind: 'pattern', shape: 'lines', color, size: 12, strokeWidth: 1, rotation };
  return {
    type: 'path',
    style: {
      stroke: color,
      strokeWidth: 1,
      dashPattern: [6, 4],
      ...(fill && { fill, fillRule: 'evenodd' }),
    },
    children: rectangleSteps(rect),
  };
};

/** 构造外框减去内框交集区域后的环形斜纹辅助路径（奇偶填充挖空）。外框面积非正或与内框完全重合时返回空数组 */
export const guideRing = (
  outer: BoundsRect,
  inner: BoundsRect,
  color: CssColorValue,
  rotation: number,
): Array<IRPath> => {
  if (outer.width <= 0 || outer.height <= 0) return [];
  const x = Math.max(outer.x, inner.x),
    y = Math.max(outer.y, inner.y);
  const width = Math.min(outer.x + outer.width, inner.x + inner.width) - x;
  const height = Math.min(outer.y + outer.height, inner.y + inner.height) - y;
  if (width === outer.width && height === outer.height) return [];
  const frame = guideFrame(outer, color, rotation);
  if (width > 0 && height > 0) frame.children.push(...rectangleSteps({ x, y, width, height }));
  return [frame];
};

/** 在指定局部坐标处生成臂长为 `4` 的十字准星辅助路径，以便与矩形锚点重合时仍可辨识 */
export const guideCross = ({ x, y }: { x: number; y: number }, color: CssColorValue): IRPath => ({
  type: 'path',
  style: { stroke: color, strokeWidth: 1 },
  children: [
    { type: 'step', kind: 'move', to: [x - 4, y] },
    { type: 'step', kind: 'line', to: [x + 4, y] },
    { type: 'step', kind: 'move', to: [x, y - 4] },
    { type: 'step', kind: 'line', to: [x, y + 4] },
  ],
});
