import { DEFAULT_EPSILON } from '../constants';
import { DEG_TO_RAD, RAD_TO_DEG } from './angle';

/** 二维向量，格式为 `[x, y]` */
export type Vector2 = [number, number];

/** 笛卡尔坐标点，格式为 `[x, y]` */
export type Position = Vector2;

/**
 * 判断值是否为有限数（排除 `Infinity`、`-Infinity` 和 `NaN`）
 * @param value 待判断的值
 * @returns 为有限数时返回 `true` 并收窄类型为 `number`
 */
export const isFiniteNumber = (value: unknown): value is number => Number.isFinite(value);

/**
 * 将数值钳制到有序闭区间 `[min, max]` 内
 * @description 调用方须保证 `min <= max`；任一输入为 `NaN` 时返回 `NaN`
 * @param value 待钳制的数值
 * @param min 区间下界（须满足 `min <= max`）
 * @param max 区间上界
 * @returns 落入 `[min, max]` 内的数值；任一输入为 `NaN` 时返回 `NaN`
 */
export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * 判断值是否为由两个有限数组成的二维坐标点
 * @param value 待判断的值
 * @returns 为有效二维点时返回 `true` 并收窄类型为 `Position`
 */
export const isFinitePoint = (value: unknown): value is Position =>
  Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1]);

/** 二维向量运算；不修改输入，单位化退化时可返回传入的 `fallback` 引用 */
export const vector2 = {
  /** 向量加法：`a + b` */
  add: (a: Vector2, b: Vector2): Vector2 => [a[0] + b[0], a[1] + b[1]],
  /** 向量减法：`a - b` */
  sub: (a: Vector2, b: Vector2): Vector2 => [a[0] - b[0], a[1] - b[1]],
  /** 标量乘法：`a * k` */
  scale: (a: Vector2, k: number): Vector2 => [a[0] * k, a[1] * k],
  /** 向量点积 */
  dot: (a: Vector2, b: Vector2): number => a[0] * b[0] + a[1] * b[1],
  /** 二维叉积标量（`a.x * b.y - a.y * b.x`） */
  cross: (a: Vector2, b: Vector2): number => a[0] * b[1] - a[1] * b[0],
  /** 向量长度（欧氏范数） */
  length: (a: Vector2): number => Math.hypot(a[0], a[1]),
  /**
   * 将向量单位化；长度小于容差时返回兜底向量
   * @param a 待单位化的向量
   * @param fallback 向量退化时返回的兜底向量（原样返回引用），默认 `[1, 0]`
   * @param epsilon 判定为零向量的长度阈值，默认 `DEFAULT_EPSILON`
   * @returns 单位向量或 `fallback`
   */
  normalize: (a: Vector2, fallback: Vector2 = [1, 0], epsilon = DEFAULT_EPSILON): Vector2 => {
    const length = Math.hypot(a[0], a[1]);
    if (Number.isFinite(length)) {
      return length <= epsilon ? fallback : [a[0] / length, a[1] / length];
    }
    if (!Number.isFinite(a[0]) || !Number.isFinite(a[1])) return fallback;
    const scale = Math.max(Math.abs(a[0]), Math.abs(a[1]));
    const sx = a[0] / scale;
    const sy = a[1] / scale;
    const scaledLength = Math.hypot(sx, sy);
    return [sx / scaledLength, sy / scaledLength];
  },
  /**
   * 将向量单位化；长度为非有限数或不大于容差时返回 `null`
   * @param a 待单位化的向量
   * @param epsilon 判定为零向量的长度阈值，默认 `0`
   * @returns 单位向量；退化时返回 `null`
   */
  normalizeOrNull: (a: Vector2, epsilon = 0): Vector2 | null => {
    const length = Math.hypot(a[0], a[1]);
    return !Number.isFinite(length) || length <= epsilon ? null : [a[0] / length, a[1] / length];
  },
  /** 将角度（度）转换为单位方向向量 */
  fromAngleDegrees: (angle: number): Vector2 => {
    const radians = angle * DEG_TO_RAD;
    return [Math.cos(radians), Math.sin(radians)];
  },
  /** 计算二维向量的角度（度，`0° = +x`，顺时针向 `+y`，范围 `(-180, 180]`） */
  toAngleDegrees: (a: Readonly<Vector2>): number => Math.atan2(a[1], a[0]) * RAD_TO_DEG,
  /** 垂直法向量 `[-y, x]`，不改变向量长度 */
  normal: (a: Vector2): Vector2 => [-a[1], a[0]],
};

/** 二维点运算；不修改输入，移动距离为 0 或两点重合时可能原样返回原点引用 */
export const point = {
  /** 计算两点之间的欧氏距离 */
  distance: (a: Position, b: Position): number => Math.hypot(b[0] - a[0], b[1] - a[1]),
  /**
   * 沿给定方向前进指定距离：`origin + direction * length`
   * @description 不会自动单位化 `direction`；仅当 `direction` 为单位向量时，实际位移距离等于 `|length|`
   */
  along: (origin: Position, direction: Vector2, length: number): Position =>
    vector2.add(origin, vector2.scale(direction, length)),
  /**
   * 沿给定反方向后退指定距离：`origin - direction * length`
   * @description 不会自动单位化 `direction`；仅当 `direction` 为单位向量时，实际位移距离等于 `|length|`
   */
  against: (origin: Position, direction: Vector2, length: number): Position =>
    vector2.sub(origin, vector2.scale(direction, length)),
  /**
   * 将起点朝目标点方向移动指定距离
   * @description `distance` 为 0 或两点重合时原样返回 `sourcePoint`；`distance` 为负时背离目标点移动
   */
  shiftToward: (sourcePoint: Position, targetPoint: Position, distance: number): Position => {
    if (distance === 0) return sourcePoint;

    const direction = vector2.normalize(vector2.sub(targetPoint, sourcePoint), [0, 0]);
    if (direction[0] === 0 && direction[1] === 0) return sourcePoint;

    return vector2.add(sourcePoint, vector2.scale(direction, distance));
  },
  /** 判断两点坐标是否严格相等，不使用容差 */
  isEqual: (a: Position, b: Position): boolean => a[0] === b[0] && a[1] === b[1],
};

/**
 * 在两点之间执行线性插值：`a + (b - a) * t`
 * @param a 起点坐标
 * @param b 终点坐标
 * @param t 插值参数；不限制在 `[0, 1]` 内，超出范围时执行线性外插
 * @returns 插值得到的坐标点
 */
export const lerp = (a: Position, b: Position, t: number): Position => {
  if (t === 0) return [a[0], a[1]];
  if (t === 1) return [b[0], b[1]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
