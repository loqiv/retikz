import type { PaintValue } from '@retikz/core';
import { vector2 } from '@retikz/math';

/** 单位方框（objectBoundingBox，0..1）内的渐变线端点 */
type GradientLine = {
  /** 渐变起点在单位包围盒中的横坐标 */
  x1: number;
  /** 渐变起点在单位包围盒中的纵坐标 */
  y1: number;
  /** 渐变终点在单位包围盒中的横坐标 */
  x2: number;
  /** 渐变终点在单位包围盒中的纵坐标 */
  y2: number;
};

/** 判断绘制值是否为指向场景资源表的引用 */
export const isPaintResourceRef = (
  paint: PaintValue | undefined,
): paint is Extract<PaintValue, { kind: 'resourceRef' }> => typeof paint === 'object' && paint.kind === 'resourceRef';

/** 按屏幕坐标系方向角（度，默认 0° 指向 +x、90° 指向 +y）计算单位包围盒内经过 `(0.5, 0.5)` 的渐变起止端点 */
export const gradientLineFromAngle = (angle: number | undefined): GradientLine => {
  const [dx, dy] = vector2.fromAngleDegrees(angle ?? 0);

  return { x1: 0.5 - dx * 0.5, y1: 0.5 - dy * 0.5, x2: 0.5 + dx * 0.5, y2: 0.5 + dy * 0.5 };
};
