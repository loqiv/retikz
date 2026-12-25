import { createDefinitionRegistryResolver } from '../_shared';
import { RetikzDataError, RetikzDataErrorCode } from '../error';
import { BUILTIN_SCALES } from './builtins';
import type { ScaleDefinition, ScaleResolution, ScaleResolveContext } from './contract';
import { ScaleOperationSchema } from './schema';
import type { IRDataScaleOperation } from './schema';

/**
 * 构建通用标量映射注册表，合并内置映射与自定义映射
 * @param custom 自定义映射定义列表；省略时复用只读内置映射注册表
 * @returns 只读的映射类型名到定义映射
 * @throws {RetikzDataError} 自定义映射类型名与内置或其他自定义名称重复
 */
export const resolveScaleRegistry = createDefinitionRegistryResolver<ScaleDefinition>({
  builtins: BUILTIN_SCALES,
  getKey: definition => definition.kind,
  formatDuplicateError: kind => `duplicate scale kind: ${kind}`,
});

/** 默认内置标量映射注册表缓存 */
const builtinRegistry = resolveScaleRegistry();

/** 仅同一 schema 解析出的参数可直接复用，解析身份不写入 JSON 声明。 */
const parsedParams = new WeakMap<object, ScaleDefinition['paramsSchema']>();

/** 包装映射结果的 `map`、`ticks`、`invert`、`rebuild` 与属性访问，将第三方异常统一转为 `RetikzDataError` */
const protectScaleResolution = (resolution: ScaleResolution, kind: string): ScaleResolution => {
  const invoke = <TResult>(callback: () => TResult): TResult => {
    try {
      return callback();
    } catch (cause) {
      if (cause instanceof RetikzDataError) throw cause;
      throw new RetikzDataError(`scale evaluation failed: ${kind}`, { cause });
    }
  };

  const { ticks, invert, rebuild } = resolution;

  return {
    map: value => {
      try {
        return resolution.map(value);
      } catch (cause) {
        if (cause instanceof RetikzDataError) throw cause;
        throw new RetikzDataError(`scale evaluation failed: ${kind}`, { cause });
      }
    },
    get domain() {
      return invoke(() => resolution.domain);
    },
    get range() {
      return invoke(() => resolution.range);
    },
    ticks: ticks === undefined ? undefined : count => invoke(() => ticks(count)),
    invert: invert === undefined ? undefined : value => invoke(() => invert(value)),
    rebuild:
      rebuild === undefined ? undefined : options => invoke(() => protectScaleResolution(rebuild(options), kind)),
    get bandwidth() {
      return invoke(() => resolution.bandwidth);
    },
    get step() {
      return invoke(() => resolution.step);
    },
    get thresholds() {
      return invoke(() => resolution.thresholds);
    },
  };
};

/**
 * 在外部输入边界校验映射声明及其专有参数
 * @param input 待校验的原始输入对象
 * @param registry 映射定义注册表；省略时使用内置映射注册表
 * @returns 经过公共 schema 与对应映射 `paramsSchema` 解析后的映射声明
 * @throws {RetikzDataError} 输入结构非法、映射类型未注册或专有参数校验失败
 */
export const parseScaleOperation = (
  input: unknown,
  registry: ReadonlyMap<string, ScaleDefinition> = builtinRegistry,
): IRDataScaleOperation => {
  try {
    const operation = ScaleOperationSchema.parse(input);
    const definition = registry.get(operation.kind);
    if (definition === undefined) {
      throw new RetikzDataError(`unregistered scale kind: ${operation.kind}`, {
        code: RetikzDataErrorCode.ProviderUnknown,
        providerKey: operation.kind,
        available: [...registry.keys()].sort(),
      });
    }
    const params = definition.paramsSchema.parse(operation.params ?? {});
    parsedParams.set(params, definition.paramsSchema);
    return { ...operation, params };
  } catch (cause) {
    if (cause instanceof RetikzDataError) throw cause;
    throw new RetikzDataError('invalid scale operation', {
      code: RetikzDataErrorCode.ScaleInvalid,
      cause,
    });
  }
};

/**
 * 根据映射声明与样本数据构建可执行的标量映射
 * @description `operation` 中显式提供的 `domain` / `range` / `reverse` 优先于 `context` 中的对应字段；返回的映射方法会把第三方异常统一包装为 `RetikzDataError`
 * @param operation 已类型化的映射声明。直接传入时按 `paramsSchema` 解析参数，复用 `parseScaleOperation` 以同一 schema 解析的参数对象时跳过重复转换
 * @param context 可选运行时上下文（样本值、默认范围、方向反转与插值器）；省略 `values` 时按空数组处理
 * @param registry 映射定义注册表；省略时使用内置映射注册表
 * @returns 独立的标量映射结果对象
 * @throws {RetikzDataError} 映射类型未注册，或映射解析过程失败
 * @example
 * ```ts
 * import { BuiltinDataScale, resolveScale } from '@retikz/data';
 *
 * const scale = resolveScale(
 *   { kind: BuiltinDataScale.Linear, domain: [0, 100], range: [0, 400] },
 * );
 * const px = scale.map(25); // 100
 * ```
 */
export const resolveScale = (
  operation: IRDataScaleOperation,
  context: Partial<ScaleResolveContext> = {},
  registry: ReadonlyMap<string, ScaleDefinition> = builtinRegistry,
): ScaleResolution => {
  const definition = registry.get(operation.kind);
  if (definition === undefined) {
    throw new RetikzDataError(`unregistered scale kind: ${operation.kind}`, {
      code: RetikzDataErrorCode.ProviderUnknown,
      providerKey: operation.kind,
      available: [...registry.keys()].sort(),
    });
  }
  try {
    const params =
      operation.params !== undefined && parsedParams.get(operation.params) === definition.paramsSchema
        ? operation.params
        : definition.paramsSchema.parse(operation.params ?? {});
    return protectScaleResolution(
      definition.resolve(
        {
          ...context,
          values: context.values ?? [],
          domain: operation.domain ?? context.domain,
          range: operation.range ?? context.range,
          reverse: operation.reverse ?? context.reverse,
        },
        params,
      ),
      operation.kind,
    );
  } catch (cause) {
    if (cause instanceof RetikzDataError) throw cause;
    throw new RetikzDataError(`scale resolution failed: ${operation.kind}`, {
      code: RetikzDataErrorCode.ScaleInvalid,
      providerKey: operation.kind,
      cause,
    });
  }
};
