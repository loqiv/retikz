import { Anchor, Side } from '../anchor';

/** 矩形每条边的起止角点（上下两边从左到右，左右两边从上到下） */
export const EDGE_ENDS = {
  [Side.Top]: [Anchor.TopLeft, Anchor.TopRight],
  [Side.Bottom]: [Anchor.BottomLeft, Anchor.BottomRight],
  [Side.Right]: [Anchor.TopRight, Anchor.BottomRight],
  [Side.Left]: [Anchor.TopLeft, Anchor.BottomLeft],
} as const satisfies Record<Side, readonly [Anchor, Anchor]>;

/** 将椭圆某一侧的比例 `t`（`0` 到 `1` 从起点到终点，`0.5` 为正中）换算为角度（度） */
export const edgeAngleDeg = (side: Side, t: number): number => {
  switch (side) {
    case Side.Top:
      return 225 + 90 * t;
    case Side.Bottom:
      return 135 - 90 * t;
    case Side.Right:
      return -45 + 90 * t;
    case Side.Left:
      return 225 - 90 * t;
  }
};
