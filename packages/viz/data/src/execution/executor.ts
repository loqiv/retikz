import { RetikzDataError } from '../error';
import type { DataTransformResolution, IRDataExecution } from '../transform';
import type {
  DataTransformExecutionOptions,
  DataTransformExecutor,
  DataTransformInputDescriptor,
  DataTransformPreparation,
  DataTransformRequestOptions,
  DataTransformResult,
  DataTransformStageImplementation,
  InputDataTransformStage,
  DataTransformStageSupport,
  DataTransformImplementationProvider,
} from './contract';
import type { LocalImplementationIndex } from './local';
import { createLocalImplementationIndex, prepareLocalTransformStage } from './local';
import { bindLocalTransformStage, createExecutionRequirements, PreparedTransformPlan } from './plan';
import { assertDataTransformModel, assertDataExecutionActive, hasDataProvenance } from './result';

/**
 * 按从低到高的优先级依次合并执行策略中的 `mode` 与 `external` 字段，全部继承后再补默认 `builtin` 模式
 * @description 后传入的配置覆盖先传入的配置，常见顺序如执行器默认配置 → 宿主根配置 → 单条声明配置
 * @param configs 按优先级从低到高排列的执行配置列表；`undefined` 项将被跳过
 * @returns 合并后的执行配置，`mode` 最终缺省为 `'builtin'`
 */
export const mergeDataExecution = (
  ...configs: ReadonlyArray<IRDataExecution | undefined>
): Required<Pick<IRDataExecution, 'mode'>> & Pick<IRDataExecution, 'external'> => {
  let mode: IRDataExecution['mode'];
  let external: IRDataExecution['external'];

  for (const config of configs) {
    if (config?.mode !== undefined) mode = config.mode;
    if (config?.external !== undefined) external = config.external;
  }

  return { mode: mode ?? 'builtin', external };
};

/**
 * 将实际阶段输入投影为仅含源句柄或字段模型的预检描述
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 * @param input 实际源输入或上游计算结果
 * @returns 供 `prepare` 使用的预检输入描述
 */
export const describeDataTransformInput = <TSource>(
  input: InputDataTransformStage<TSource>,
): DataTransformInputDescriptor<TSource> =>
  input.kind === 'source' ? input : { kind: 'result', model: input.result.model };

/** 数据变换执行器内部实现，持有已注册的外部提供者与本地变换实现；每次 `prepare` 独立生成请求级计划 */
class TransformExecutor<TSource> implements DataTransformExecutor<TSource> {
  private readonly providers = new Map<string, DataTransformImplementationProvider<TSource>>();
  private readonly localIndex: LocalImplementationIndex;

  constructor(private readonly options: DataTransformExecutionOptions<TSource>) {
    this.prepare = this.prepare.bind(this);
    for (const registration of options.externalProviders ?? []) {
      if (this.providers.has(registration.name))
        throw new RetikzDataError(`data: duplicate external provider "${registration.name}"`);
      this.providers.set(registration.name, registration.provider);
    }

    this.localIndex = createLocalImplementationIndex(options);
  }

  /** 对全部变换阶段执行能力预检并固定每阶段的路由实现（外部提供者或本地实现），预检期间不计算行数据 */
  async prepare(
    descriptor: DataTransformInputDescriptor<TSource>,
    resolution: DataTransformResolution,
    request: DataTransformRequestOptions = {},
  ): Promise<DataTransformPreparation<TSource>> {
    assertDataExecutionActive(request.signal);
    assertDataTransformModel(resolution.inputModel, descriptor.model);
    const options = this.options;
    const selected: Array<DataTransformStageImplementation<TSource>> = [];
    const localStages = new Set<number>();
    const requirements = createExecutionRequirements(request);
    let inputDescriptor = descriptor;
    for (const [operationIndex, stage] of resolution.stages.entries()) {
      assertDataExecutionActive(request.signal);
      const policy = mergeDataExecution(options.dataExecution, request.dataExecution, stage.dataExecution);
      let support: DataTransformStageSupport<TSource> | undefined;
      if (policy.mode !== 'builtin') {
        const provider = policy.external === undefined ? undefined : this.providers.get(policy.external);
        if (provider === undefined)
          throw new RetikzDataError(`data: external provider "${policy.external ?? ''}" is not registered`, {
            operationIndex,
          });

        try {
          support = await provider.resolve(stage, {
            operationIndex,
            input: inputDescriptor,
            requirements,
            signal: request.signal,
          });
        } catch (cause) {
          throw new RetikzDataError(`data: capability query failed at index ${operationIndex}`, {
            cause,
            operationIndex,
          });
        }

        assertDataExecutionActive(request.signal);
        if (support.kind === 'unsupported' && support.diagnostics.length === 0)
          throw new RetikzDataError('data: unsupported provider must return diagnostics', { operationIndex });
        if (support.kind === 'unsupported' && policy.mode === 'external') return support;
      }

      if (support === undefined || support.kind === 'unsupported') {
        const implementation = this.localIndex.transforms.get(stage.operation.kind);
        if (implementation === undefined)
          return {
            kind: 'unsupported',
            diagnostics: [
              {
                code: 'NO_LOCAL_IMPLEMENTATION',
                operationIndex,
                message: `data: "${stage.operation.kind}" has no local implementation`,
              },
            ],
          };

        if (implementation.definition !== stage.definition)
          throw new RetikzDataError(
            `data: implementation "${stage.operation.kind}" references a different Definition`,
            { operationIndex },
          );

        const local = prepareLocalTransformStage(stage, this.localIndex);
        if (local === undefined)
          return {
            kind: 'unsupported',
            diagnostics: [
              {
                code: 'NO_LOCAL_OPERATOR',
                operationIndex,
                message: `data: "${stage.operation.kind}" has no local implementation for all operators`,
              },
            ],
          };

        if (inputDescriptor.kind === 'source' && options.materializeSource === undefined)
          return {
            kind: 'unsupported',
            diagnostics: [
              {
                code: 'NO_MATERIALIZER',
                operationIndex,
                message: 'data: native source requires materializeSource for local execution',
              },
            ],
          };

        localStages.add(operationIndex);
        support = {
          kind: 'supported',
          implementation: bindLocalTransformStage(stage, operationIndex, {
            local,
            materializeSource: options.materializeSource,
            requirements,
            signal: request.signal,
          }),
        };
      }

      if (support.implementation.definition !== stage.definition)
        throw new RetikzDataError('data: provider returned a different semantic Definition', { operationIndex });

      selected.push(support.implementation);
      inputDescriptor = { kind: 'result', model: stage.outputModel };
    }

    if (resolution.stages.length === 0 && descriptor.kind === 'source' && options.materializeSource === undefined)
      return {
        kind: 'unsupported',
        diagnostics: [
          { code: 'NO_MATERIALIZER', message: 'data: empty native source plan requires materializeSource' },
        ],
      };
    return new PreparedTransformPlan({
      descriptor,
      resolution,
      request,
      requirements,
      materializeSource: options.materializeSource,
      selected,
      localStages,
    });
  }
}

/**
 * 创建数据变换执行器，将能力预检与实际数据计算分离
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源；默认 `never` 表示不接入原生源
 * @param options 默认执行策略、本地计算实现与具名外部提供者；省略时仅使用内置本地计算
 * @returns 可执行 `prepare` 预检并绑定执行的 `DataTransformExecutor`
 * @throws {RetikzDataError} 外部提供者名称重复或本地计算实现重复注册
 * @example
 * ```ts
 * import { createDataTransformExecutor, executeDataTransforms, resolveDataTransforms } from '@retikz/data';
 *
 * const executor = createDataTransformExecutor();
 * const model = [{ name: 'sales', type: 'continuous' as const }];
 * const resolution = resolveDataTransforms(
 *   [{ operation: { kind: 'sort', params: { field: 'sales', order: 'descending' } } }],
 *   model,
 * );
 * const result = await executeDataTransforms(
 *   { kind: 'result', result: { rows: [{ sales: 10 }, { sales: 30 }], model } },
 *   resolution,
 *   executor,
 * );
 * ```
 */
export const createDataTransformExecutor = <TSource = never>(
  options: DataTransformExecutionOptions<TSource> = {},
): DataTransformExecutor<TSource> => new TransformExecutor(options);

/**
 * 预检通过后绑定并执行一次。预检不支持时合并诊断消息，仅取首条的阶段下标。需要每条诊断的错误码与路径时，请直接调用 `executor.prepare`
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 * @param input 本次实际源输入或上游计算结果
 * @param resolution 语义解析完成的变换计划
 * @param executor 承担能力预检与阶段计算的执行器
 * @param options 本次请求的执行策略、溯源要求、血缘配置与取消信号
 * @returns 所有阶段执行并校验完成后的结果 Promise
 * @throws {RetikzDataError} 预检不支持、输入不匹配、阶段计算失败、结果校验不通过或请求被取消时拒绝 Promise
 */
export const executeDataTransforms = async <TSource>(
  input: InputDataTransformStage<TSource>,
  resolution: DataTransformResolution,
  executor: DataTransformExecutor<TSource>,
  options: DataTransformRequestOptions = {},
): Promise<DataTransformResult> => {
  const ready = await executor.prepare(describeDataTransformInput(input), resolution, {
    ...options,
    provenance: options.provenance === true || hasDataProvenance(input),
  });
  if (ready.kind === 'unsupported')
    throw new RetikzDataError(ready.diagnostics.map(diagnostic => diagnostic.message).join('; '), {
      operationIndex: ready.diagnostics[0]?.operationIndex,
    });

  return ready.bind(input).execute();
};
