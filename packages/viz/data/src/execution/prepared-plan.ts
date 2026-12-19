import { RetikzDataError } from '../error';
import type { DataTransformResult } from '../model';
import { createDataLineageRecorder, toDataLineageOptions } from '../provenance';
import type {
  AnyDataTransformImplementation,
  DataTransformContext,
  DataTransformResolution,
  DataTransformSemanticContext,
  DataTransformStage,
} from '../transform';
import { resolveDataTransformOutputModel } from '../transform';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from './apply';
import type {
  DataTransformExecution,
  DataTransformExecutionOptions,
  DataTransformExecutionRequirements,
  DataTransformInputDescriptor,
  DataTransformPreparation,
  DataTransformRequestOptions,
  DataTransformStageImplementation,
  InputDataTransformStage,
} from './contract';
import {
  assertDataExecutionActive,
  assertDataTransformModel,
  assertDataTransformResult,
  hasDataProvenance,
} from './result';
import { TransformExecution } from './run';

/** 预检通过后生成的固定阶段执行计划，可重复 `bind` 到符合同一字段模型的实际输入，每次绑定返回独立的一次性执行实例 */
export class PreparedTransformPlan<TSource> implements Extract<DataTransformPreparation<TSource>, { kind: 'ready' }> {
  /** 已完成预检后对调用方返回的判别值 */
  readonly kind = 'ready';

  /** 本次预检固定的来源保留与事件记录要求 */
  readonly requirements: DataTransformExecutionRequirements;

  /** 当前请求的取消信号 */
  get signal(): AbortSignal | undefined {
    return this.request.signal;
  }

  constructor(
    private readonly descriptor: DataTransformInputDescriptor<TSource>,
    /** 全部阶段共享的字段模型与语义计划 */
    readonly resolution: DataTransformResolution,
    private readonly request: DataTransformRequestOptions,
    private readonly materializeSource: DataTransformExecutionOptions<TSource>['materializeSource'],
    /** 预检阶段为各变换选定的实现，绑定与执行期间不再重新路由 */
    readonly selected: ReadonlyArray<DataTransformStageImplementation<TSource>>,
    /** 落在本地执行的阶段下标集合，用于区分首阶段源物化产生的血缘事件 */
    readonly localStages: ReadonlySet<number>,
  ) {
    this.bind = this.bind.bind(this);
    const lineage = toDataLineageOptions(request.lineage);
    this.requirements = {
      preserveProvenance: request.provenance === true,
      ...(lineage === undefined ? {} : { lineage }),
    };
  }

  /** 校验实际输入与预检描述、字段模型及溯源要求一致，然后创建一次性执行实例 */
  bind(input: InputDataTransformStage<TSource>): DataTransformExecution {
    assertDataExecutionActive(this.signal);
    assertDataTransformModel(this.descriptor.model, input.kind === 'source' ? input.model : input.result.model);
    if (
      input.kind !== this.descriptor.kind ||
      (input.kind === 'source' && this.descriptor.kind === 'source' && input.source !== this.descriptor.source)
    )
      throw new RetikzDataError('data: bound input does not match its prepared descriptor');

    if (!this.requirements.preserveProvenance && hasDataProvenance(input))
      throw new RetikzDataError('data: bound input has provenance not covered by preflight requirements');
    if (input.kind === 'result') assertDataTransformResult(this.descriptor.model, input.result);
    return new TransformExecution(this, input);
  }

  /** 调用外部 `materializeSource` 将原生数据源句柄物化为规范数据结果，并校验取消信号、字段模型与溯源约束 */
  async materialize(
    input: Extract<InputDataTransformStage<TSource>, { kind: 'source' }>,
  ): Promise<DataTransformResult> {
    const materializer = this.materializeSource;
    if (materializer === undefined) throw new RetikzDataError('data: source materializer is unavailable');

    assertDataExecutionActive(this.signal);
    let result: DataTransformResult;

    try {
      result = await materializer(input.source, input.model, { requirements: this.requirements, signal: this.signal });
    } catch (cause) {
      throw new RetikzDataError('data: source materialization failed', { cause });
    }

    assertDataExecutionActive(this.signal);
    assertDataTransformResult(input.model, result);
    if (!this.requirements.preserveProvenance && hasDataProvenance({ kind: 'result', result }))
      throw new RetikzDataError('data: materialized provenance is not covered by preflight requirements');

    return result;
  }

  /** 将单个本地变换阶段包装为统一阶段实现：首阶段为原生源时先执行物化，再运行本地计算并记录血缘事件 */
  bindLocalStage(
    stage: DataTransformStage,
    operationIndex: number,
    local: (context: DataTransformContext) => AnyDataTransformImplementation,
  ): DataTransformStageImplementation<TSource> {
    return {
      definition: stage.definition,
      execute: async current => {
        const lineageOptions = this.requirements.lineage;
        const result = current.kind === 'result' ? current.result : await this.materialize(current);
        const lineage =
          lineageOptions === undefined
            ? undefined
            : createDataLineageRecorder({ ...lineageOptions, sink: undefined, retainEvents: true });
        const context: DataTransformContext = this.requirements.preserveProvenance
          ? { ...DEFAULT_DATA_TRANSFORM_CONTEXT, lineage }
          : { ...DEFAULT_DATA_TRANSFORM_CONTEXT, groupProvenance: row => row, lineage };
        if (current.kind === 'source') lineage?.recordSource(result.rows);
        const rows = await local(context).apply(result.rows, stage.operation as never, context);
        const semantic: DataTransformSemanticContext = { model: result.model, registries: context.registries };
        const output = stage.definition.outputModel(stage.operation as never, semantic);
        lineage?.recordTransformStep({
          operationIndex,
          operation: stage.operation,
          inputRows: result.rows,
          outputRows: rows,
          inputFields: stage.definition.inputFields?.(stage.operation as never, semantic) ?? [],
          outputFields: (output.kind === 'preserve' ? output.outputs : output.fields)
            .filter(
              field =>
                output.kind === 'preserve' ||
                field.type === undefined ||
                typeof field.type === 'string' ||
                field.type.from !== field.field,
            )
            .map(field => field.field),
        });

        return {
          rows,
          model: resolveDataTransformOutputModel(result.model, output),
          ...(result.lineage === undefined && lineage === undefined
            ? {}
            : {
                lineage: { events: [...(result.lineage?.events ?? []), ...(lineage?.events ?? [])] },
              }),
        };
      },
    };
  }
}
