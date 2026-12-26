import { DEG_TO_RAD, vector2 } from '@retikz/math';
import type { Vector2 } from '@retikz/math';

/** 消除三角函数接近零的浮点噪声（如 cos(±90°)、sin(180°)），避免脏浮点污染方向向量与旋转角 */
export const snapTrigZero = (value: number): number => (Math.abs(value) < 1e-12 ? 0 : value);

/** 根据屏幕坐标系顺时针角度（度，0° = +x）计算去噪后的单位方向向量 */
export const calculateUnitDirection = (angleDegrees: number): Vector2 => {
  const [x, y] = vector2.fromAngleDegrees(angleDegrees);
  return [snapTrigZero(x), snapTrigZero(y)];
};

/** 计算单位切向量在屏幕坐标系下的右手法向（sideSign = 1）或反侧法向（sideSign = -1） */
export const calculateRightHandNormal = (tangent: Readonly<Vector2>, sideSign: 1 | -1 = 1): Vector2 => {
  const [normalX, normalY] = vector2.normal([tangent[0], tangent[1]]);
  return [snapTrigZero(normalX * sideSign), snapTrigZero(normalY * sideSign)];
};

/** 计算矩形尺寸按指定角度（度）旋转后的轴对齐包围盒尺寸 */
export const calculateRotatedBoxSize = (
  size: { width: number; height: number },
  rotateDegrees: number,
): { width: number; height: number } => {
  const radians = Math.abs(rotateDegrees) * DEG_TO_RAD;
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));

  return { width: size.width * cosine + size.height * sine, height: size.width * sine + size.height * cosine };
};
