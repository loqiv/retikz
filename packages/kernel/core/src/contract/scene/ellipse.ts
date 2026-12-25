import type { BoundsRect } from '@retikz/math';
import { DEG_TO_RAD, ellipse } from '@retikz/math';

import type {
  ScenePrimitiveBase,
  ScenePrimitiveFill,
  ScenePrimitiveStroke,
  ScenePrimitiveOpacity,
  ScenePrimitiveEffects,
} from './base';

/** 椭圆图元的中心、半轴与旋转 */
export type EllipsePrimitiveGeometry = {
  /** 椭圆中心的局部 x 坐标 */
  cx: number;
  /** 椭圆中心的局部 y 坐标 */
  cy: number;
  /** 椭圆水平半轴长度 */
  rx: number;
  /** 椭圆垂直半轴长度 */
  ry: number;
  /**
   * 绕中心旋转度数
   * @default 0
   */
  rotate?: number;
};

/** 椭圆原语，圆形复用 rx=ry 的同一 Scene 分支 */
export type EllipsePrimitive = ScenePrimitiveBase &
  ScenePrimitiveFill &
  ScenePrimitiveStroke &
  ScenePrimitiveOpacity &
  ScenePrimitiveEffects &
  EllipsePrimitiveGeometry & {
    /** 标识椭圆场景图元 */
    type: 'ellipse';
  };

/** 椭圆场景外接矩形的计算选项 */
export type SceneEllipseBoundsOptions = {
  /**
   * 是否忽略 `rotate`，返回未旋转局部坐标系下的外接矩形
   * @default false
   */
  ignoreRotate?: boolean;
};

/**
 * 计算椭圆场景图元的轴对齐外接矩形
 * @description 默认计入 `primitive.rotate` 计算旋转后的解析外接矩形；传入 `options.ignoreRotate: true` 时忽略旋转，返回未旋转局部坐标系中的外接矩形
 * @param primitive 椭圆图元的中心、半轴与可选旋转角度（度）
 * @param options 可选边界计算配置
 * @returns 新建的轴对齐外接矩形
 */
export const calculateSceneEllipseBounds = (
  primitive: EllipsePrimitiveGeometry,
  options?: SceneEllipseBoundsOptions,
): BoundsRect =>
  ellipse.bounds({
    x: primitive.cx,
    y: primitive.cy,
    rx: primitive.rx,
    ry: primitive.ry,
    rotate: options?.ignoreRotate ? 0 : (primitive.rotate ?? 0) * DEG_TO_RAD,
  });
