import { expect, inject, test } from 'vitest';

import { referenceSampling, sampling, shortLatencySampling, singleObservationSampling } from './sampling';
import type { BenchmarkIdentity, BenchmarkMeasurement } from './types';

/** 生命周期钩子在单次计时之外执行；dispose 在成功或失败后释放整个场景 */
export type BenchmarkExecution<T> = {
  run: () => T;
  verify: (result: T) => void;
  beforeEach?: () => void;
  afterEach?: () => void;
  dispose?: () => void;
  /** 按运行顺序返回同次操作的分段样本；公共驱动剔除预热 */
  readSampleTimings?: () => ReadonlyArray<Readonly<Record<string, number>>>;
  observations?: Readonly<Record<string, number>>;
};

/** 异步操作基准执行契约，生命周期钩子在单次计时之外执行 */
export type AsyncBenchmarkExecution<T> = {
  run: () => Promise<T>;
  verify: (result: T) => void | Promise<void>;
  beforeEach?: () => void | Promise<void>;
  afterEach?: () => void | Promise<void>;
  dispose?: () => void | Promise<void>;
  /** 按运行顺序返回同次操作的分段样本；公共驱动剔除预热 */
  readSampleTimings?: () => ReadonlyArray<Readonly<Record<string, number>>>;
  observations?: Readonly<Record<string, number>>;
};

/** 按场景身份与参考档标志解析采样协议与展示名称 */
const resolveScenarioRegistration = (identity: BenchmarkIdentity, reference: boolean) => {
  const { id, sampleLimit, shortLatencySampling: useShortLatency } = identity;
  const single = sampleLimit === 1;
  const name = single ? id + '/single' : reference ? id + '/reference' : id;
  const options = single
    ? singleObservationSampling
    : reference
      ? referenceSampling
      : sampleLimit === 10 || useShortLatency
        ? shortLatencySampling
        : sampling;
  return { single, name, options, mode: single || reference ? ('reference' as const) : ('normal' as const) };
};

/** 注册同步算法场景；fixture 构造和结果断言均在计时区间之外 */
export const defineBenchmark = <T>(
  identity: BenchmarkIdentity,
  setup: () => BenchmarkExecution<T>,
  reference = false,
  timeout = 120_000,
): void => {
  const { id, dimensions, sampleLimit } = identity;
  const { name, options, mode } = resolveScenarioRegistration(identity, reference);
  test(name, { timeout }, async ({ bench, task }) => {
    task.meta.benchmarkDimensions = dimensions;
    const phase = inject('benchmarkPhase') ?? 'latency';
    task.meta.benchmarkPhase = phase;
    if (phase === 'allocation') {
      if (reference || sampleLimit !== undefined) {
        task.meta.allocation = {
          status: 'skipped',
          calls: 0,
          warmupCalls: 0,
          sampleCount: 0,
          samplingInterval: 0,
          reason: '限次或参考档不额外执行分配采样',
        };
        return;
      }
      const execution = setup();
      try {
        const { measureAllocations } = await import('./allocation');
        task.meta.allocation = await measureAllocations(execution);
      } finally {
        execution.dispose?.();
      }
      return;
    }
    const { run, verify, beforeEach, afterEach, dispose, observations, readSampleTimings } = setup();
    const expectedCalls = options.iterations + options.warmupIterations;
    let calls = 0;
    let result: T | undefined;
    const measurement: BenchmarkMeasurement = {
      mode,
      sampling: options,
      calls: 0,
      ...(observations ? { observations } : {}),
    };
    task.meta.measurement = measurement;
    try {
      const measured = await bench(id, { async: false, beforeEach, afterEach }, () => {
        calls++;
        if (calls > expectedCalls) throw new Error('Benchmark exceeded its configured call limit');
        result = run();
      }).run(options);
      expect(calls).toBe(expectedCalls);
      expect(measured.latency.samples).toHaveLength(options.iterations);
      // run 可以合法返回 undefined，因此用调用次数而非返回值判断是否执行
      expect(calls).toBeGreaterThan(0);
      if (readSampleTimings) {
        const timings = readSampleTimings();
        expect(timings.length).toBe(calls);
        measurement.sampleTimingsMs = timings.slice(options.warmupIterations);
        expect(measurement.sampleTimingsMs.length).toBe(options.iterations);
      }
      verify(result as T);
    } finally {
      measurement.calls = calls;
      dispose?.();
    }
  });
};

/** 注册异步操作场景（如阶段式执行器预检与异步变换）；分配阶段暂跳过以防异步微任务失真归因 */
export const defineAsyncBenchmark = <T>(
  identity: BenchmarkIdentity,
  setup: () => AsyncBenchmarkExecution<T>,
  reference = false,
  timeout = 120_000,
): void => {
  const { id, dimensions } = identity;
  const { name, options, mode } = resolveScenarioRegistration(identity, reference);
  test(name, { timeout }, async ({ bench, task }) => {
    task.meta.benchmarkDimensions = dimensions;
    const phase = inject('benchmarkPhase') ?? 'latency';
    task.meta.benchmarkPhase = phase;
    if (phase === 'allocation') {
      task.meta.allocation = {
        status: 'skipped',
        calls: 0,
        warmupCalls: 0,
        sampleCount: 0,
        samplingInterval: 0,
        reason: '异步操作不参与同步调用栈分配归因采样',
      };
      return;
    }
    const { run, verify, beforeEach, afterEach, dispose, observations, readSampleTimings } = setup();
    const expectedCalls = options.iterations + options.warmupIterations;
    let calls = 0;
    let result: T | undefined;
    const measurement: BenchmarkMeasurement = {
      mode,
      sampling: options,
      calls: 0,
      ...(observations ? { observations } : {}),
    };
    task.meta.measurement = measurement;
    try {
      const measured = await bench(id, { async: true, beforeEach, afterEach }, async () => {
        calls++;
        if (calls > expectedCalls) throw new Error('Benchmark exceeded its configured call limit');
        result = await run();
      }).run(options);
      expect(calls).toBe(expectedCalls);
      expect(measured.latency.samples).toHaveLength(options.iterations);
      expect(calls).toBeGreaterThan(0);
      if (readSampleTimings) {
        const timings = readSampleTimings();
        expect(timings.length).toBe(calls);
        measurement.sampleTimingsMs = timings.slice(options.warmupIterations);
        expect(measurement.sampleTimingsMs.length).toBe(options.iterations);
      }
      await verify(result as T);
    } finally {
      measurement.calls = calls;
      await dispose?.();
    }
  });
};
