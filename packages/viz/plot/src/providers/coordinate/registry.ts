import type { AnyCoordinateDefinition } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { DimensionRole } from '../../shared';
import { CARTESIAN_COORDINATES, POLAR_COORDINATES } from './features';

const CANONICAL_ROLE_ORDER = [DimensionRole.X, DimensionRole.Y, DimensionRole.Z] as const;

/**
 * 内置坐标系的 registry 元数据
 * @description 这里只收集内置 definition，不直接暴露具体 frame 工厂。lowering 会把它与用户传入的 definition
 *   合并成同一个 registry，因此内置坐标与扩展坐标共享 schema 提取、resolve、capability 消费流程
 */
export const BUILTIN_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  ...CARTESIAN_COORDINATES,
  ...POLAR_COORDINATES,
];

/**
 * 解析坐标系 registry
 * @description 内置坐标系总是先注册；用户自定义 definition 不能覆盖内置 type，也不能彼此重复。
 *   返回值是一次编译使用的完整 registry，后续通过 coordinate.type 找到 definition，经由 definition.schema 解析
 *   operation，并由 `resolve/coordinate` 编排 `layout` 与 `createFrame` 得到运行时坐标帧
 * @param custom 自定义坐标定义；省略时仅注册内置坐标系
 * @returns 按坐标类型索引的完整定义表
 * @throws {RetikzPlotError} 位置角色重复、非规范 `[x, y, z]` 前缀、`maxAxisReservePasses` 非正整数或注册类型冲突
 */
export const resolveCoordinateRegistry = (
  custom?: ReadonlyArray<AnyCoordinateDefinition>,
): Map<string, AnyCoordinateDefinition> => {
  // 校验坐标系定位角色必须为连续规范前缀 ['x'] / ['x', 'y'] / ['x', 'y', 'z']
  const assertCoordinateRoles = (type: string, roles: ReadonlyArray<string>): void => {
    const seen = new Set<string>();

    for (const role of roles) {
      if (seen.has(role)) {
        throw new RetikzPlotError(`plot: coordinate "${type}" has duplicate coordinate role: "${role}"`, {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: { providerKey: type, role },
        });
      }

      seen.add(role);
    }

    let isCanonicalPrefix = roles.length >= 1 && roles.length <= CANONICAL_ROLE_ORDER.length;
    for (let index = 0; isCanonicalPrefix && index < roles.length; index += 1) {
      if (!Object.hasOwn(roles, index) || roles[index] !== CANONICAL_ROLE_ORDER[index]) {
        isCanonicalPrefix = false;
      }
    }
    if (!isCanonicalPrefix) {
      throw new RetikzPlotError(
        `plot: coordinate "${type}" roles [${roles.join(', ')}] must be a canonical prefix of [x, y, z]`,
        {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: { providerKey: type, expected: 'canonical prefix of [x, y, z]', received: [...roles] },
        },
      );
    }
  };

  const assertMaxAxisReservePasses = (type: string, maxPasses: number | undefined): void => {
    if (maxPasses === undefined) return;
    if (!Number.isInteger(maxPasses) || maxPasses < 1) {
      throw new RetikzPlotError(
        `plot: coordinate "${type}" maxAxisReservePasses must be a positive integer (got ${String(maxPasses)})`,
        {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: { providerKey: type, received: maxPasses, expected: 'positive integer' },
        },
      );
    }
  };

  const registry = new Map<string, AnyCoordinateDefinition>();

  for (const def of BUILTIN_COORDINATES) {
    const { type } = def;
    assertCoordinateRoles(type, def.roles);
    assertMaxAxisReservePasses(type, def.maxAxisReservePasses);
    registry.set(type, def);
  }

  for (const def of custom ?? []) {
    const { type } = def;
    assertCoordinateRoles(type, def.roles);
    assertMaxAxisReservePasses(type, def.maxAxisReservePasses);
    if (registry.has(type)) {
      throw new RetikzPlotError(`plot: duplicate coordinate registration: "${type}"`, {
        code: RetikzPlotErrorCode.ProviderDuplicate,
        details: { providerKey: type },
      });
    }

    registry.set(type, def);
  }

  return registry;
};
