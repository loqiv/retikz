import { DEFAULT_EPSILON } from '../constants';
import type { Position } from '../primitives';
import { vector2 } from '../primitives';
import type { Circle } from './circle';

/** 三角形外接圆与内切圆构造 */
export const triangle = {
  /**
   * 计算三角形的外接圆（经过三个顶点的圆）
   * @param a 第一个顶点
   * @param b 第二个顶点
   * @param c 第三个顶点
   * @returns 外接圆；三点共线或近似共线时返回 `null`
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  circumCircle: (a: Position, b: Position, c: Position): Circle | null => {
    const bx = b[0] - a[0];
    const by = b[1] - a[1];
    const cx = c[0] - a[0];
    const cy = c[1] - a[1];
    const b2 = bx * bx + by * by;
    const c2 = cx * cx + cy * cy;
    const bcx = cx - bx;
    const bcy = cy - by;
    const scaleSq = Math.max(b2, c2, bcx * bcx + bcy * bcy);
    if (scaleSq === 0) return null;

    const d = 2 * (bx * cy - by * cx);
    if (Math.abs(d) <= DEFAULT_EPSILON * scaleSq) return null;

    const ux = (cy * b2 - by * c2) / d;
    const uy = (bx * c2 - cx * b2) / d;
    if (!Number.isFinite(ux) || !Number.isFinite(uy)) return null;

    return { center: [a[0] + ux, a[1] + uy], radius: Math.hypot(ux, uy) };
  },
  /**
   * 计算三角形的内切圆（与三条边相切的圆）
   * @param a 第一个顶点
   * @param b 第二个顶点
   * @param c 第三个顶点
   * @returns 内切圆；三点共线或退化时返回 `null`
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  incircle: (a: Position, b: Position, c: Position): Circle | null => {
    const sideLengthA = vector2.length([b[0] - c[0], b[1] - c[1]]);
    const sideLengthB = vector2.length([c[0] - a[0], c[1] - a[1]]);
    const sideLengthC = vector2.length([a[0] - b[0], a[1] - b[1]]);
    const perimeter = sideLengthA + sideLengthB + sideLengthC;
    if (!Number.isFinite(perimeter) || perimeter === 0) return null;

    const area = Math.abs(vector2.cross([b[0] - a[0], b[1] - a[1]], [c[0] - a[0], c[1] - a[1]])) / 2;
    if (!Number.isFinite(area) || area <= DEFAULT_EPSILON * perimeter * perimeter) return null;

    const center: Position = [
      (sideLengthA * a[0] + sideLengthB * b[0] + sideLengthC * c[0]) / perimeter,
      (sideLengthA * a[1] + sideLengthB * b[1] + sideLengthC * c[1]) / perimeter,
    ];

    return { center, radius: area / (perimeter / 2) };
  },
};
