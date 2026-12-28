import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { ProviderRegistry } from '../../providers';
import type { IRBoundary } from '../../schemas';
import { BuiltinShape } from '../../schemas';
import { parseProviderPayload } from '../provider';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveRadiusToken } from '../theme-tokens';
import { resolveNodeShapePreset } from './shape';
import type { CanonicalNodeBoundary, NodeBoundaryResolveContext } from './types';

/**
 * 为连接面选择定义并解析参数，几何计算留到节点尺寸确定之后
 * @description 未指定或指定 shape 时沿用节点自身形状；其余名称先查询连接面注册表，再查询形状注册表
 */
export const resolveNodeBoundary = (
  boundary: IRBoundary | undefined,
  context: NodeBoundaryResolveContext,
): CanonicalNodeBoundary => {
  if (boundary === undefined || boundary === 'shape') {
    return {
      name: context.visualDefinition.name,
      definition: context.visualDefinition,
      params: context.visualParams,
      isShape: true,
    };
  }

  const type = typeof boundary === 'string' ? boundary : boundary.type;
  const rawParams = typeof boundary === 'string' ? {} : (boundary.params ?? {});
  const paramsPath = [...(context.irPath ?? []), 'boundary', 'params'];
  const boundaryDef = context.boundaryRegistry.get(type);
  if (boundaryDef !== undefined) {
    return {
      name: type,
      definition: boundaryDef,
      params: parseProviderPayload({
        capability: 'boundary',
        providerName: type,
        irPath: paramsPath,
        payloadName: 'params',
        schema: boundaryDef.paramsSchema,
        value: rawParams,
      }),
      isShape: false,
    };
  }

  const resolvedShape = resolveNodeShapePreset(boundary);
  const shapeDef = context.shapeRegistry.get(resolvedShape.type);
  if (shapeDef !== undefined) {
    const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
    const materializedParams =
      (resolvedShape.type === BuiltinShape.Rectangle || resolvedShape.type === BuiltinShape.Polygon) &&
      typeof resolvedShape.params.cornerRadius === 'string'
        ? {
            ...resolvedShape.params,
            cornerRadius: resolveRadiusToken(resolvedShape.params.cornerRadius, theme.tokens.radius, [
              ...paramsPath,
              'cornerRadius',
            ]),
          }
        : resolvedShape.params;
    return {
      name: resolvedShape.type,
      definition: shapeDef,
      params: parseProviderPayload({
        capability: 'shape',
        providerName: resolvedShape.type,
        irPath: paramsPath,
        payloadName: 'params',
        schema: shapeDef.paramsSchema,
        value: materializedParams,
      }),
      isShape: true,
    };
  }

  // 按名称排序列出已注册定义，供未知连接面的错误信息使用
  const registeredNames = <TDefinition>(registry: ProviderRegistry<TDefinition>): string => {
    const names = [...registry.keys()];
    return names.sort().join(', ') || '(none registered)';
  };

  throw new RetikzCoreError(
    RetikzCoreErrorCode.Resolve,
    `Unknown connection surface provider '${type}'; registered boundaries: ${registeredNames(context.boundaryRegistry)}; registered shapes: ${registeredNames(context.shapeRegistry)}. Pass boundary definitions via options.boundaries or shape definitions via options.shapes.`,
  );
};

/** 按键名排序序列化 JSON 值，并保留 `-0` 与 `+0` 区分 */
const serializeBoundaryValue = (value: unknown): string => {
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(serializeBoundaryValue).join(',')}]`;
  const entries: Array<string> = [];
  for (const key of Object.keys(value).sort()) {
    const entry = (value as Record<string, unknown>)[key];
    if (entry !== undefined) entries.push(`${JSON.stringify(key)}:${serializeBoundaryValue(entry)}`);
  }
  return `{${entries.join(',')}}`;
};

/** 将连接面声明序列化为带类型标识的锚点缓存键，区分省略值、视觉形状、字符串名与对象参数（保留 `-0` 语义） */
export const boundaryKey = (boundary: IRBoundary | undefined): string => {
  if (boundary === undefined) return 'd';
  if (boundary === 'shape') return 's';
  if (typeof boundary === 'string') return `n:${boundary.length}:${boundary}`;
  return `o:${boundary.type.length}:${boundary.type}:${serializeBoundaryValue(boundary.params ?? {})}`;
};
