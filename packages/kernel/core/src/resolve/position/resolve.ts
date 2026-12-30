import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { DEFAULT_POSITION_DISTANCE, getDefaultCoreThemeTokens } from '../../providers';
import type { IRAbsoluteTarget, IRCoordinate, IRPolarPosition } from '../../schemas';
import type { SpacingTokenRef } from '../../shared';
import { ThemeMode } from '../../shared';
import { resolveDefaultPositionDistance } from '../style';
import { resolveSpacingToken } from '../theme-tokens';
import type {
  CanonicalAbsoluteTarget,
  CanonicalPolarPosition,
  CanonicalPosition,
  PositionResolveContext,
} from './types';

const DEFAULT_POSITION_DISTANCE_PATH: PropertyPath = Object.freeze(['position', 'distance']);

/**
 * 解析方向定位中的 `distance`（支持有限数值、`$spacing.*` Token 与缺省回退）
 * @param rawDistance 作者显式声明的距离或间距 Token；省略时回退 `defaultDistance`
 * @param defaultDistance 已确定的默认方向间距（可选；未传时从 `theme.defaults.position.distance` 或 `DEFAULT_POSITION_DISTANCE` 解析）
 * @param theme 当前规范化主题（用于展开 `$spacing.*` Token）
 * @param fieldPath 诊断定位路径；省略时复用冻结的 `['position', 'distance']`
 * @returns 解析后的数值距离
 */
export const resolveAtDistance = (
  rawDistance: number | SpacingTokenRef | undefined,
  defaultDistance?: number,
  theme?: CanonicalTheme,
  fieldPath: PropertyPath = DEFAULT_POSITION_DISTANCE_PATH,
): number => {
  if (rawDistance === undefined) {
    return (
      defaultDistance ??
      (theme === undefined ? DEFAULT_POSITION_DISTANCE : resolveDefaultPositionDistance(undefined, theme))
    );
  }
  if (typeof rawDistance === 'number') return rawDistance;
  return resolveSpacingToken(
    rawDistance,
    (theme?.tokens ?? getDefaultCoreThemeTokens(ThemeMode.Light)).spacing,
    fieldPath,
  );
};

/** 补齐嵌套极坐标原点，不执行引用查询 */
export const resolvePolarPosition = (position: IRPolarPosition): CanonicalPolarPosition => {
  const { origin = [0, 0], angle, radius } = position;
  return {
    origin: typeof origin === 'string' || Array.isArray(origin) ? origin : resolvePolarPosition(origin),
    angle,
    radius,
  };
};

/** 补齐绝对目标中的嵌套位置表达式 */
export const resolveAbsoluteTarget = (target: IRAbsoluteTarget): CanonicalAbsoluteTarget => {
  if (Array.isArray(target) || 'id' in target) return target;
  if ('between' in target) {
    return {
      between: [resolveAbsoluteTarget(target.between[0]), resolveAbsoluteTarget(target.between[1])],
      fraction: target.fraction,
    };
  }
  if ('offset' in target) {
    return {
      of: typeof target.of === 'string' || Array.isArray(target.of) ? target.of : resolvePolarPosition(target.of),
      offset: target.offset,
    };
  }
  return resolvePolarPosition(target);
};

/** 将稀疏坐标声明确定为完整位置表达式，几何引用留给编译阶段 */
export const resolvePosition = (
  position: IRCoordinate['position'],
  context: PositionResolveContext = {},
): CanonicalPosition => {
  if (Array.isArray(position)) return position;
  if ('direction' in position) {
    const fieldPath =
      typeof position.distance === 'string' && context.fieldPath !== undefined
        ? [...context.fieldPath, 'distance']
        : DEFAULT_POSITION_DISTANCE_PATH;
    const distance = resolveAtDistance(position.distance, context.positionDistance, context.theme, fieldPath);
    return { ...position, distance };
  }
  return resolveAbsoluteTarget(position) as CanonicalPosition;
};
