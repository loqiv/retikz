import type { CenteredBox, Position } from '@retikz/math';
import { lerp, localToWorld } from '@retikz/math';

import type { Side } from '../anchor';
import { Anchor } from '../anchor';
import { EDGE_ENDS } from './edge';

/** 获取矩形局部坐标系下的八方位锚点偏移 */
const localRectAnchor = (r: CenteredBox, name: Anchor): Position => {
  const halfW = r.width / 2;
  const halfH = r.height / 2;

  switch (name) {
    case Anchor.Top:
      return [0, -halfH];
    case Anchor.Bottom:
      return [0, halfH];
    case Anchor.Right:
      return [halfW, 0];
    case Anchor.Left:
      return [-halfW, 0];
    case Anchor.TopRight:
      return [halfW, -halfH];
    case Anchor.TopLeft:
      return [-halfW, -halfH];
    case Anchor.BottomRight:
      return [halfW, halfH];
    case Anchor.BottomLeft:
      return [-halfW, halfH];
  }
};

/** 矩形的方位锚点和边上取点工具 */
export const rect = {
  /** 获取矩形八个方位锚点之一的位置，包含旋转；中心直接取 `[r.x, r.y]` */
  anchor: (r: CenteredBox, name: Anchor): Position => localToWorld(r, localRectAnchor(r, name)),
  /** 按 0 到 1 的比例在矩形指定边上取点，包含旋转 */
  edgePoint: (r: CenteredBox, side: Side, t: number): Position => {
    const [a, b] = EDGE_ENDS[side];
    return localToWorld(r, lerp(localRectAnchor(r, a), localRectAnchor(r, b), t));
  },
};
