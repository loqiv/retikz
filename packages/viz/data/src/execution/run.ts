import { RetikzDataError } from '../error';
import type { DataLineageEvent } from '../provenance';
import { createDataLineageRecorder, importDataLineageEvents } from '../provenance';
import type { DataTransformResolution } from '../transform';
import type {
  DataTransformExecution,
  DataTransformExecutionRequirements,
  DataTransformResult,
  DataTransformStageImplementation,
  InputDataTransformStage,
} from './contract';
import { assertDataExecutionActive, assertDataTransformResult } from './result';

/** `TransformExecution` 运行期所需的只读计划视图（由 `PreparedTransformPlan` 实现，避免 `plan <-> run` 环依赖） */
export type TransformExecutionPlan<TSource> = Readonly<{
  resolution: DataTransformResolution;
  selected: ReadonlyArray<DataTransformStageImplementation<TSource>>;
  localStages: ReadonlySet<number>;
  requirements: DataTransformExecutionRequirements;
  signal?: AbortSignal;
  materialize: (input: Extract<InputDataTransformStage<TSource>, { kind: 'source' }>) => Promise<DataTransformResult>;
}>;

/** 深度结构比较血缘事件中的常规值（纯对象、数组、原始值），避免热路径 `JSON.parse(JSON.stringify(...))` */
const isLineageValueEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((value, index) => isLineageValueEqual(value, right[index]));
  }
  const leftKeys = Object.keys(left).filter(key => (left as Record<string, unknown>)[key] !== undefined);
  const rightKeys = Object.keys(right).filter(key => (right as Record<string, unknown>)[key] !== undefined);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    key =>
      Object.hasOwn(right, key) &&
      isLineageValueEqual((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
  );
};

/** 比较两条血缘事件是否结构等价，用于剔除外部提供者原样回传的历史事件前缀 */
const isLineageEventEqual = (left: DataLineageEvent, right: DataLineageEvent): boolean =>
  left === right || (left.kind === right.kind && isLineageValueEqual(left, right));

/** 绑定到具体输入的单次执行实例，调用 `execute()` 即消费执行权，禁止重复运行 */
export class TransformExecution<TSource> implements DataTransformExecution {
  private consumed = false;

  constructor(
    private readonly plan: TransformExecutionPlan<TSource>,
    private readonly input: InputDataTransformStage<TSource>,
  ) {
    this.execute = this.execute.bind(this);
  }

  /** 启动本次执行；重复调用同步抛错，且失败或取消后不恢复执行权 */
  execute(): Promise<DataTransformResult> {
    if (this.consumed) throw new RetikzDataError('data: execution can only run once; execution right consumed');

    this.consumed = true;
    assertDataExecutionActive(this.plan.signal);
    return this.run();
  }

  /** 按预检固定的阶段顺序依次执行变换、校验每阶段输出模型并汇总本次血缘事件；若无变换且输入仍为原生源则执行物化 */
  private async run(): Promise<DataTransformResult> {
    const input = this.input;
    const { resolution, selected, localStages, requirements, signal } = this.plan;
    const lineageOptions = requirements.lineage;
    const retainPriorEvents =
      lineageOptions === undefined || lineageOptions.sink === undefined || lineageOptions.retainEvents === true;
    let current = input;
    const events = input.kind === 'result' && retainPriorEvents ? [...(input.result.lineage?.events ?? [])] : [];
    if (lineageOptions !== undefined && input.kind === 'result') {
      const source = createDataLineageRecorder({ ...lineageOptions, sink: undefined, retainEvents: true });
      source.recordSource(input.result.rows);
      events.push(...importDataLineageEvents(source.events, lineageOptions));
    }

    for (const [operationIndex, implementation] of selected.entries()) {
      assertDataExecutionActive(signal);
      let result: DataTransformResult;

      try {
        result = await implementation.execute(current);
      } catch (cause) {
        throw new RetikzDataError(`data: execution failed at index ${operationIndex}`, {
          cause,
          operationIndex,
        });
      }

      assertDataExecutionActive(signal);
      try {
        assertDataTransformResult(resolution.stages[operationIndex].outputModel, result);
      } catch (cause) {
        throw new RetikzDataError(`data: invalid result model or values at index ${operationIndex}`, {
          cause,
          operationIndex,
        });
      }
      const previousEvents = current.kind === 'result' ? (current.result.lineage?.events ?? []) : [];
      const returnedEvents = result.lineage?.events ?? [];
      let added: ReadonlyArray<DataLineageEvent>;
      if (localStages.has(operationIndex) || previousEvents.length === 0) {
        added = returnedEvents;
      } else {
        let prefix = 0;
        while (
          prefix < previousEvents.length &&
          prefix < returnedEvents.length &&
          isLineageEventEqual(previousEvents[prefix], returnedEvents[prefix])
        )
          prefix++;

        const previousSet = new Set(previousEvents);
        added = returnedEvents.slice(prefix).filter(event => !previousSet.has(event));
      }
      const recorded =
        lineageOptions === undefined
          ? current.kind === 'source' && localStages.has(operationIndex)
            ? added
            : []
          : importDataLineageEvents(added, lineageOptions, operationIndex);
      events.push(...recorded);
      current = {
        kind: 'result',
        result: {
          rows: result.rows,
          model: result.model,
          ...(events.length === 0 ? {} : { lineage: { events: [...events] } }),
        },
      };
    }

    if (current.kind === 'source') {
      const materialized = await this.plan.materialize(current);
      events.push(
        ...(lineageOptions === undefined
          ? (materialized.lineage?.events ?? [])
          : importDataLineageEvents(materialized.lineage?.events ?? [], lineageOptions)),
      );
      if (lineageOptions !== undefined) {
        const source = createDataLineageRecorder({
          ...lineageOptions,
          sink: undefined,
          retainEvents: true,
        });
        source.recordSource(materialized.rows);
        events.push(...importDataLineageEvents(source.events, lineageOptions));
      }

      current = { kind: 'result', result: materialized };
    }

    const result = current.result;
    assertDataExecutionActive(signal);

    return {
      rows: result.rows,
      model: result.model,
      ...(events.length === 0 && lineageOptions === undefined ? {} : { lineage: { events } }),
    };
  }
}
