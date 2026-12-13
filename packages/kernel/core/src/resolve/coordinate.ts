import type { IRCoordinate } from '../schemas';
import type { CanonicalPosition, PositionResolveContext } from './position';
import { resolvePosition } from './position';

/** 已确定标识与位置配置的坐标，最终位置由编译阶段计算 */
export type CanonicalCoordinate = {
  /** 坐标声明的标识 */
  id: IRCoordinate['id'];
  /** 补全默认值后的位置配置 */
  position: CanonicalPosition;
};

/** 确定坐标标识与位置配置，补全依赖上下文的默认值 */
export const resolveCoordinate = (input: IRCoordinate, context: PositionResolveContext): CanonicalCoordinate => ({
  id: input.id,
  position: resolvePosition(input.position, context),
});
