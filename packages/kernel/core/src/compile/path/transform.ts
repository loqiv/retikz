import { boundsOf, centerOfBounds } from '@retikz/math';

import type { Transform } from '../../contract';
import type { IRPathScale, IRPosition } from '../../schemas';
import { applyTransformChain } from '../_shared';

/** 一组点的 axis-aligned 包围盒中心 */
export const calculatePathBoundsCenter = (pts: ReadonlyArray<IRPosition>): IRPosition => {
  const bounds = boundsOf(pts);
  return bounds === undefined ? [Number.NaN, Number.NaN] : centerOfBounds(bounds);
};

/** path rotate / scale transform 构造输入 */
type InputPathTransforms = {
  /** 绕路径包围盒中心旋转的角度，单位为度；未指定时不生成旋转 */
  rotate: number | undefined;
  /** 绕路径包围盒中心应用的统一或分轴缩放 */
  scale: IRPathScale | undefined;
  /** 旋转和缩放共用的路径包围盒中心 */
  center: IRPosition;
  /** 统一变换中心与平移量的数值精度 */
  round: (n: number) => number;
};

/** 把 path 的 rotate / scale 编译为绕 bbox 中心的 transforms */
export const lowerPathTransforms = ({ rotate, scale, center, round }: InputPathTransforms): Array<Transform> => {
  const out: Array<Transform> = [];
  if (rotate !== undefined) {
    out.push({ kind: 'rotate', degrees: rotate, cx: round(center[0]), cy: round(center[1]) });
  }

  if (scale !== undefined) {
    const sx = typeof scale === 'number' ? scale : scale.x;
    const sy = typeof scale === 'number' ? undefined : scale.y;

    // 绕 bbox center 缩放：translate(center) ∘ scale ∘ translate(-center)
    const scaleT: Transform = { kind: 'scale', x: sx };
    if (sy !== undefined) scaleT.y = sy;
    out.push({ kind: 'translate', x: round(center[0]), y: round(center[1]) }, scaleT, {
      kind: 'translate',
      x: round(-center[0]),
      y: round(-center[1]),
    });
  }

  return out;
};

/** 将 path bbox 点投影到整体 transform 后的坐标 */
export const applyPathTransforms = (
  points: ReadonlyArray<IRPosition>,
  transforms: ReadonlyArray<Transform>,
): Array<IRPosition> => points.map(p => applyTransformChain(p, transforms));
