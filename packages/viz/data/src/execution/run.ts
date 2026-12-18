import { isJsonStructurallyEqual } from '@retikz/foundation';

import { RetikzDataError } from '../error';
import type { DataTransformResult } from '../model';
import type { DataLineageEvent } from '../provenance';
import { createDataLineageRecorder, importDataLineageEvents } from '../provenance';
import type { DataTransformExecution, InputDataTransformStage } from './contract';
import type { PreparedTransformPlan } from './prepared-plan';
import { assertDataExecutionActive, assertDataTransformResult } from './result';

/** 按 JSON 结构比较两条血缘事件是否等价，用于剔除外部提供者原样回传的历史事件前缀 */
const isLineageEventEqual = (left: DataLineageEvent, right: DataLineageEvent): boolean =>
  left === right ||
  (left.kind === right.kind &&
    isJsonStructurallyEqual(JSON.parse(JSON.stringify(left)), JSON.parse(JSON.stringify(right))));

/**
 * 绑定到具体输入的单次执行实例，调用 `execute()` 即消费执行权，禁止重复运行
 * @template TSource 本次绑定的原生源句柄类型
 */
export class TransformExecution<TSource> implements DataTransformExecution {
  private consumed = false;

  constructor(
    private readonly plan: PreparedTransformPlan<TSource>,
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
    let current = input;
    const events = input.kind === 'result' ? [...(input.result.lineage?.events ?? [])] : [];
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
      let prefix = 0;

      while (
        prefix < previousEvents.length &&
        prefix < returnedEvents.length &&
        isLineageEventEqual(previousEvents[prefix], returnedEvents[prefix])
      )
        prefix++;

      const added = returnedEvents.slice(prefix).filter(event => !previousEvents.includes(event));
      const recorded =
        lineageOptions === undefined
          ? current.kind === 'source' && localStages.has(operationIndex)
            ? added
            : []
          : importDataLineageEvents(added, lineageOptions, operationIndex);
      events.push(...recorded);
      current = {
        kind: 'result',
        result: { ...result, ...(events.length === 0 ? {} : { lineage: { events: [...events] } }) },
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
      ...result,
      ...(events.length === 0 && lineageOptions === undefined ? {} : { lineage: { events } }),
    };
  }
}
