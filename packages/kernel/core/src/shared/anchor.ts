import type { ValueOf } from '@retikz/foundation';
import type { Vector2 } from '@retikz/math';

/** 中心 anchor 独立于各方向 anchor 词汇，由消费方按场景单独处理 */
export const CenterAnchor = {
  Center: 'center',
} as const;

/** 标准直边方向名称，是 core 内部唯一 side 词汇 */
export const Side = {
  Top: 'top',
  Right: 'right',
  Bottom: 'bottom',
  Left: 'left',
} as const;

/** 标准角方向名称，是 core 内部唯一 corner 词汇 */
export const Corner = {
  TopRight: 'top-right',
  TopLeft: 'top-left',
  BottomRight: 'bottom-right',
  BottomLeft: 'bottom-left',
} as const;

/** 标准方位 anchor 名称，是 core 内部唯一方向 anchor 词汇 */
export const Anchor = {
  ...Side,
  ...Corner,
} as const;

export type CenterAnchor = ValueOf<typeof CenterAnchor>;

export type Side = ValueOf<typeof Side>;

export type Corner = ValueOf<typeof Corner>;

export type Anchor = ValueOf<typeof Anchor>;

/** 按上、右、下、左顺序列出四边方向 */
export const sideValues = [Side.Top, Side.Right, Side.Bottom, Side.Left] as const satisfies Readonly<Array<Side>>;

/** 按右上、左上、右下、左下顺序列出四角方向 */
const cornerValues = [
  Corner.TopRight,
  Corner.TopLeft,
  Corner.BottomRight,
  Corner.BottomLeft,
] as const satisfies Readonly<Array<Corner>>;

/** 先列四边、再列四角的八方向边界锚点集合 */
export const anchorValues = [...sideValues, ...cornerValues] as const satisfies Readonly<Array<Anchor>>;

const anchorSet = new Set<string>(anchorValues);

/**
 * 标准方向 anchor 在屏幕坐标系里的单位向量
 * @description 对角分量归一化，保证斜向 distance 与水平 / 垂直 distance 等长
 */
export const anchorUnitVectorByAnchor = {
  [Side.Top]: [0, -1],
  [Side.Bottom]: [0, 1],
  [Side.Left]: [-1, 0],
  [Side.Right]: [1, 0],
  [Corner.TopLeft]: [-Math.SQRT1_2, -Math.SQRT1_2],
  [Corner.TopRight]: [Math.SQRT1_2, -Math.SQRT1_2],
  [Corner.BottomLeft]: [-Math.SQRT1_2, Math.SQRT1_2],
  [Corner.BottomRight]: [Math.SQRT1_2, Math.SQRT1_2],
} satisfies Record<Anchor, Vector2>;

/** 判断字符串是否为标准方向 anchor 或 center */
export const isAnchor = (name: string): name is CenterAnchor | Anchor =>
  name === CenterAnchor.Center || anchorSet.has(name);

/** 判断字符串是否为标准方向 anchor（不含 center） */
export const isDirectionalAnchor = (name: string): name is Anchor => anchorSet.has(name);
