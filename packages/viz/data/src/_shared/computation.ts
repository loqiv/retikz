import type { Awaitable } from '@retikz/foundation';

/** 可同时以同步或异步方式驱动的计算生成器。算法通过 `yield` 交出求值函数，由外层驱动器求值并回传结果，避免同一算法写两份实现 */
export type DataComputation<TResult> = Generator<() => unknown, TResult, unknown>;

/** 在生成器中求值一次可能同步或异步的回调并集中恢复其返回类型 `T`（规避 `Generator.next` 传参为 `unknown`） */
export function* computeDataValue<T>(action: () => Awaitable<T>): DataComputation<T> {
  return (yield action) as T;
}

/** 同步运行 `DataComputation` 生成器，要求其中所有 `yield` 出的回调均同步返回结果 */
export const runDataComputation = <T>(computation: DataComputation<T>): T => {
  let step = computation.next();

  while (!step.done) {
    try {
      step = computation.next(step.value());
    } catch (cause) {
      step = computation.throw(cause);
    }
  }

  return step.value;
};

/** 异步运行 `DataComputation` 生成器，依次等待每个 `yield` 出的回调完成后再继续下一步 */
export const runDataComputationAsync = async <T>(computation: DataComputation<T>): Promise<T> => {
  let step = computation.next();

  while (!step.done) {
    try {
      step = computation.next(await step.value());
    } catch (cause) {
      step = computation.throw(cause);
    }
  }

  return step.value;
};
