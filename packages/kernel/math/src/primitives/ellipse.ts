import type { CenteredShape } from '../transforms';
import { localToWorld, worldToLocal } from '../transforms';
import type { BoundsHalfAxes, BoundsRect } from './bounds';
import type { Position } from './point';

/** 椭圆：中心 + 半轴 + 可选旋转 */
export type Ellipse = CenteredShape & {
  /** 沿本地 +x 的半轴长度 */
  rx: number;
  /** 沿本地 +y 的半轴长度 */
  ry: number;
};

/** 以中心描述的矩形盒 */
export type CenteredBox = CenteredShape & {
  /** 矩形盒宽度 */
  width: number;
  /** 矩形盒高度 */
  height: number;
};

/** 椭圆外接内部盒的半轴策略 */
export type EllipseCircumscribeMode = 'proportional' | 'equal';

/** 基于中心、本地半轴和可选旋转的椭圆运算 */
export const ellipse = {
  /** 返回椭圆中心的新坐标元组 */
  center: (e: Ellipse): Position => [e.x, e.y],
  /** 矩形盒的内接椭圆 */
  inscribedInBox: (box: CenteredBox): Ellipse => ({
    x: box.x,
    y: box.y,
    rx: box.width / 2,
    ry: box.height / 2,
    rotate: box.rotate,
  }),
  /**
   * 包住内部盒的椭圆外接半轴
   * @description `proportional` 保持内部盒宽高比例，`equal` 使用等轴圆包住内部盒
   * @param innerHalfAxes 待包围矩形盒的半宽与半高
   * @param mode 半轴策略；默认 'proportional'
   * @returns 包住矩形盒的椭圆半轴，新建对象
   */
  circumscribedHalfAxes: (
    innerHalfAxes: BoundsHalfAxes,
    mode: EllipseCircumscribeMode = 'proportional',
  ): BoundsHalfAxes => {
    if (mode === 'equal') {
      const radius = Math.hypot(innerHalfAxes.halfWidth, innerHalfAxes.halfHeight);
      return { halfWidth: radius, halfHeight: radius };
    }
    return {
      halfWidth: innerHalfAxes.halfWidth * Math.SQRT2,
      halfHeight: innerHalfAxes.halfHeight * Math.SQRT2,
    };
  },
  /** 判断点是否在椭圆内，含边界 */
  contains: (e: Ellipse, p: Position): boolean => {
    if (e.rx === 0 || e.ry === 0) return false;
    const [lx, ly] = worldToLocal(e, p);
    return Math.hypot(lx / e.rx, ly / e.ry) <= 1;
  },
  /**
   * 计算从椭圆中心射向目标点的射线与椭圆边界的交点
   * @description 椭圆退化（半轴为 0）或目标点与中心重合时返回椭圆中心
   * @param e 椭圆定义
   * @param toward 射线指向的目标点
   * @returns 椭圆边界上的交点坐标
   */
  boundaryPoint: (e: Ellipse, toward: Position): Position => {
    if (e.rx === 0 || e.ry === 0) return [e.x, e.y];

    const [lx, ly] = worldToLocal(e, toward);
    if (lx === 0 && ly === 0) return [e.x, e.y];
    if (ly === 0) return localToWorld(e, [lx > 0 ? Math.abs(e.rx) : -Math.abs(e.rx), 0]);
    if (lx === 0) return localToWorld(e, [0, ly > 0 ? Math.abs(e.ry) : -Math.abs(e.ry)]);

    const norm = Math.hypot(lx / e.rx, ly / e.ry);
    if (!Number.isFinite(norm) || norm === 0) return [e.x, e.y];

    return localToWorld(e, [lx / norm, ly / norm]);
  },
  /**
   * 计算椭圆（支持可选旋转弧度）的轴对齐外接矩形
   * @description `rotate` 省略或为 `0` 时直接返回局部未旋转外接矩形；否则按解析极值计算旋转后的精确轴对齐包围盒
   * @param e 椭圆定义（`rotate` 单位为弧度）
   * @returns 新建的轴对齐外接矩形
   */
  bounds: (e: Ellipse): BoundsRect => {
    const rotate = e.rotate ?? 0;
    if (rotate === 0) {
      const halfWidth = Math.abs(e.rx);
      const halfHeight = Math.abs(e.ry);
      return {
        x: e.x - halfWidth,
        y: e.y - halfHeight,
        width: halfWidth * 2,
        height: halfHeight * 2,
      };
    }

    const cos = Math.cos(rotate);
    const sin = Math.sin(rotate);
    const halfWidth = Math.hypot(e.rx * cos, e.ry * sin);
    const halfHeight = Math.hypot(e.rx * sin, e.ry * cos);

    return {
      x: e.x - halfWidth,
      y: e.y - halfHeight,
      width: halfWidth * 2,
      height: halfHeight * 2,
    };
  },
};
