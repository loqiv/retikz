import type { JsonObject } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../errors';
import type { RibbonPathSchema } from './path-schema';
import type { RibbonWidthProfileDefinition } from './profile-contract';
import type { RibbonEndpointSchema, RibbonPathOptionsSchema, RibbonSamplingSchema, RibbonWidthSchema } from './schema';

/** 经 `RibbonPathSchema` 校验并补齐默认值后的完整流带路径类型，供编译阶段使用 */
export type CanonicalRibbonPath = ZodInfer<typeof RibbonPathSchema>;

/** 经 `RibbonEndpointSchema` 校验并补齐默认值后的流带端点配置类型 */
export type CanonicalRibbonEndpoint = ZodInfer<typeof RibbonEndpointSchema>;

/** 经 `RibbonWidthSchema` 校验并补齐默认值后的流带宽度规则类型 */
export type CanonicalRibbonWidth = ZodInfer<typeof RibbonWidthSchema>;

/** 经 `RibbonSamplingSchema` 校验并补齐默认值后的流带采样策略类型 */
export type CanonicalRibbonSampling = ZodInfer<typeof RibbonSamplingSchema>;

/** 经 `RibbonPathOptionsSchema` 校验并补齐默认值后的流带选项类型，按 `mode` 区分中心线与边界两种分支 */
export type CanonicalRibbonOptions = ZodInfer<typeof RibbonPathOptionsSchema>;

/** 编译期对流带宽度规则的解析结果，在 `profile` 模式下附带匹配到的宽度函数定义与校验后的参数 */
export type RibbonWidthResolution =
  | Readonly<{
      /** 经 schema 解析后的非 `profile` 流带宽度规则 */
      width: Exclude<CanonicalRibbonWidth, { kind: 'profile' }>;
    }>
  | Readonly<{
      /** 经 schema 解析后的 `profile` 流带宽度规则 */
      width: Extract<CanonicalRibbonWidth, { kind: 'profile' }>;
      /** 匹配到的宽度函数定义 */
      definition: RibbonWidthProfileDefinition;
      /** 经定义 `paramsSchema` 或 JSON 对象校验后的参数 */
      params: JsonObject;
    }>;

/** 规范化已解析的流带选项。`centerline` 且 `stops` 宽度模式下返回按 `offset` 升序排列的新对象（不修改原数组），其余情况原样返回 */
export const resolveRibbonOptions = (options: CanonicalRibbonOptions): CanonicalRibbonOptions => {
  if (options.mode === 'boundary' || options.width.kind !== 'stops') return options;

  return {
    ...options,
    width: { ...options.width, stops: [...options.width.stops].sort((a, b) => a.offset - b.offset) },
  };
};

/** 解析流带宽度规则，在 `profile` 模式下查表并校验参数（省略时按 `{}` 校验）。名称未注册或参数非法时抛出 `ResolveInvalid` 错误 */
export const resolveRibbonWidth = (
  width: CanonicalRibbonWidth,
  profiles: ReadonlyMap<string, RibbonWidthProfileDefinition>,
  irPath: string,
): RibbonWidthResolution => {
  if (width.kind !== 'profile') return { width };

  const definition = profiles.get(width.name);
  if (definition === undefined) {
    const available = [...profiles.keys()].sort();
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.ResolveInvalid,
      message: `Unknown Ribbon width profile '${width.name}' at ${irPath} (available: ${available.join(', ')}).`,
      details: { name: width.name, path: irPath, available },
    });
  }

  const paramsPath = `${irPath}.params`;
  const rawParams = width.params ?? {};
  let params: JsonObject = rawParams;

  if (definition.paramsSchema !== undefined) {
    const parsed = definition.paramsSchema.safeParse(rawParams);
    if (!parsed.success) {
      const issues = parsed.error.issues.map(issue => {
        const subPath = issue.path.map(String).join('.');
        return {
          path: subPath.length > 0 ? `${paramsPath}.${subPath}` : paramsPath,
          message: issue.message,
        };
      });
      const firstIssue = issues.at(0);
      const issuePath = firstIssue?.path ?? paramsPath;
      throw new RetikzExtensionError({
        code: RetikzExtensionErrorCode.ResolveInvalid,
        message: `Ribbon width profile '${width.name}' params are invalid at ${issuePath}${firstIssue === undefined ? '' : `: ${firstIssue.message}`}`,
        details: { name: width.name, path: issuePath, issues },
        cause: parsed.error,
      });
    }
    params = parsed.data;
  }

  return { width, definition, params };
};
