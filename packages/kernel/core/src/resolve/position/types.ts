import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import type { IRPosition, IRAtPosition, IRAbsoluteTarget } from '../../schemas';

/** 已补齐原点的极坐标表达式，引用在编译阶段求值 */
export type CanonicalPolarPosition = {
  origin: string | IRPosition | CanonicalPolarPosition;
  angle: number;
  radius: number;
};

/** 已确定偏移基点表达式的位置 */
export type CanonicalOffsetPosition = {
  of: string | IRPosition | CanonicalPolarPosition;
  offset: IRPosition;
};

/** 已补齐嵌套位置默认值的绝对目标 */
export type CanonicalAbsoluteTarget =
  | IRPosition
  | Extract<IRAbsoluteTarget, { id: string }>
  | CanonicalPolarPosition
  | CanonicalOffsetPosition
  | CanonicalBetweenPosition;

/** 已确定插值比例与两端表达式的位置 */
export type CanonicalBetweenPosition = {
  between: [CanonicalAbsoluteTarget, CanonicalAbsoluteTarget];
  fraction: number;
};

/** 已物化数值距离的方向定位表达式 */
export type CanonicalAtPosition = Omit<IRAtPosition, 'distance'> & {
  distance: number;
};

/** 静态默认值已补全的位置意图，引用仍待编译求值 */
export type CanonicalPosition =
  | IRPosition
  | CanonicalPolarPosition
  | CanonicalOffsetPosition
  | CanonicalBetweenPosition
  | CanonicalAtPosition;

/** 位置默认值解析环境 */
export type PositionResolveContext = {
  /** 方向定位缺省距离；省略时由 `theme` 默认距离或内置基线 `24` 兜底 */
  positionDistance?: number;
  /** 当前场景主题（用于解析 `$spacing.*` 距离 Token 与缺省距离） */
  theme?: CanonicalTheme;
  /** 声明位置路径，用于 Token 错误定位 */
  fieldPath?: PropertyPath;
};
