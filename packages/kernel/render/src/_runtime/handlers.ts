import { isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit } from '@retikz/reconciler';

import { HydrationController } from '../_hydration';
import type {
  HydrationContext,
  HydrationContextBuilder,
  HydrationHandler,
  HydrationHandlers,
  HydrationUpdateOptions,
  Locate,
} from '../_hydration';
import type { InputRenderRuntimeConfig, RenderHandlerContribution } from './config';
import type { SceneRuntimeSnapshot } from './frame';
import { runBestEffortCleanup } from './renderer';
import type { RenderMode } from './renderer';

const EMPTY_HYDRATION_LOCATE: Locate = () => null;
const EMPTY_HANDLERS: HydrationHandlers = Object.freeze(Object.create(null) as HydrationHandlers);
const EMPTY_HYDRATION_UPDATE: HydrationUpdateOptions = Object.freeze({
  handlers: EMPTY_HANDLERS,
  locate: EMPTY_HYDRATION_LOCATE,
  buildContext: undefined,
});

/** 帧级纯水合绑定描述（不含 DOM 监听生命周期） */
export type RuntimeHydrationBinding = Readonly<{
  handlers: HydrationHandlers;
  locate: Locate;
  buildContext: HydrationContextBuilder;
}>;

type InputRuntimeHydrationTransaction = Readonly<{
  host: EventTarget;
  renderer: RenderMode;
  existing: HydrationController | undefined;
  previousBinding: RuntimeHydrationBinding | undefined;
}>;

/** 隔离事件回调抛出的异常，并交由宿主全局错误出口异步上报 */
const reportHandlerError = (error: unknown): void => {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else
    queueMicrotask(() => {
      throw error;
    });
};

/** 封装单次提交事务内水合控制器的创建/原地更新与原子回滚生命周期 */
export class RuntimeHydrationTransaction {
  private controller: HydrationController | undefined;
  private applied = false;

  constructor(private readonly input: InputRuntimeHydrationTransaction) {}

  /** 首次存在回调时创建控制器，已有控制器时原地更新 */
  apply(binding: RuntimeHydrationBinding | undefined): HydrationController | undefined {
    const { existing, host, renderer } = this.input;
    this.applied = true;
    if (existing !== undefined) {
      existing.update(binding ?? EMPTY_HYDRATION_UPDATE);
      this.controller = existing;
      return existing;
    }

    if (binding === undefined) {
      this.controller = undefined;
      return undefined;
    }

    this.controller = new HydrationController(host, binding.handlers, binding.locate, binding.buildContext, renderer);
    return this.controller;
  }

  /** 回滚或丢弃本次新建的候选控制器；复用既有控制器时为空操作 */
  disposeCandidate(): void {
    if (this.input.existing !== undefined || this.controller === undefined) return;
    const candidate = this.controller;
    this.controller = undefined;
    candidate.dispose();
  }

  /** 事务回滚时将既有控制器恢复到提交前绑定 */
  restorePrevious(): void {
    const { existing, previousBinding } = this.input;
    if (!this.applied || existing === undefined) return;
    existing.update(previousBinding ?? EMPTY_HYDRATION_UPDATE);
  }
}

/** 判断前后两份运行时配置的事件处理器贡献列表是否在结构上完全一致（用于跳过 `mergeRenderHandlers`） */
export const hasSameHandlerContributions = (
  previousConfig: InputRenderRuntimeConfig | undefined,
  nextConfig: InputRenderRuntimeConfig,
): boolean =>
  isObjectPropertiesEqual(previousConfig?.handlerContributions, nextConfig.handlerContributions, { depth: 4 });

/** 准备仅推进 `snapshot` 的轻量空补丁提交事务，供双后端渲染器共用 */
export const prepareSnapshotCommit = (
  committed: { snapshot: SceneRuntimeSnapshot | undefined },
  snapshot: SceneRuntimeSnapshot,
): ReconcilerPreparedCommit => {
  const previousSnapshot = committed.snapshot;
  let didCommit = false;
  return {
    commit: () => {
      committed.snapshot = snapshot;
      didCommit = true;
    },
    rollback: () => {
      if (didCommit) committed.snapshot = previousSnapshot;
    },
    dispose: () => undefined,
  };
};

type HydrationCommittedState<TBinding extends RuntimeHydrationBinding> = {
  snapshot: SceneRuntimeSnapshot | undefined;
  hydration: HydrationController | undefined;
  hydrationBinding: TBinding | undefined;
  config: InputRenderRuntimeConfig | undefined;
};

type InputPrepareHydrationOnlyCommit<TBinding extends RuntimeHydrationBinding, TExtra> = Readonly<{
  host: EventTarget;
  renderer: RenderMode;
  committed: HydrationCommittedState<TBinding>;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  createBinding: () => Readonly<{ binding: TBinding | undefined; extra?: TExtra }>;
  applyExtra?: (extra: TExtra | undefined) => () => void;
}>;

/** 准备仅更新水合绑定与配置的轻量提交事务（不触碰 DOM / 位图，回滚时严格保持 `disposeCandidate → 还原字段 → restorePrevious` 顺序） */
export const prepareHydrationOnlyCommit = <TBinding extends RuntimeHydrationBinding, TExtra = undefined>(
  input: InputPrepareHydrationOnlyCommit<TBinding, TExtra>,
): ReconcilerPreparedCommit => {
  const { host, renderer, committed, snapshot, config, createBinding, applyExtra } = input;
  const previousSnapshot = committed.snapshot;
  const previousHydration = committed.hydration;
  const previousBinding = committed.hydrationBinding;
  const previousConfig = committed.config;
  const hydrationTx = new RuntimeHydrationTransaction({
    host,
    renderer,
    existing: previousHydration,
    previousBinding,
  });

  let didCommit = false;
  let rollbackExtra: (() => void) | undefined;

  return {
    commit: () => {
      const prepared = createBinding();
      const hydration = hydrationTx.apply(prepared.binding);
      committed.snapshot = snapshot;
      committed.hydration = hydration;
      committed.hydrationBinding = prepared.binding;
      committed.config = config;
      rollbackExtra = applyExtra?.(prepared.extra);
      didCommit = true;
    },
    rollback: () => {
      runBestEffortCleanup([
        () => hydrationTx.disposeCandidate(),
        () => {
          if (!didCommit) return;
          committed.snapshot = previousSnapshot;
          committed.hydration = previousHydration;
          committed.hydrationBinding = previousBinding;
          committed.config = previousConfig;
          rollbackExtra?.();
        },
        () => hydrationTx.restorePrevious(),
      ]);
    },
    dispose: () => undefined,
  };
};

/**
 * 按注册序号合并事件处理器贡献列表
 * @description 同一图元的同一事件按 `registration` 升序依次执行；单个回调抛错会被隔离并异步上报，不阻断后续回调
 * @param contributions 事件处理器贡献列表
 * @returns 按图元 ID 与事件名聚合后的事件处理器映射表
 */
export const mergeRenderHandlers = (contributions?: ReadonlyArray<RenderHandlerContribution>): HydrationHandlers => {
  if (contributions === undefined || contributions.length === 0) return EMPTY_HANDLERS;

  const registrations = new Map<string, Map<string, Array<HydrationHandler>>>();
  let sorted = true;
  for (let index = 1; index < contributions.length; index += 1) {
    if (contributions[index].registration < contributions[index - 1].registration) {
      sorted = false;
      break;
    }
  }
  const ordered = sorted
    ? contributions
    : [...contributions].sort((left, right) => left.registration - right.registration);

  for (const contribution of ordered) {
    for (const [id, handlers] of Object.entries(contribution.handlers)) {
      let events = registrations.get(id);

      for (const [event, handler] of Object.entries(handlers) as Array<[string, HydrationHandler | undefined]>) {
        if (handler === undefined) continue;
        if (events === undefined) {
          events = new Map<string, Array<HydrationHandler>>();
          registrations.set(id, events);
        }
        const callbacks = events.get(event) ?? [];
        callbacks.push(handler);
        events.set(event, callbacks);
      }
    }
  }

  if (registrations.size === 0) return EMPTY_HANDLERS;

  const merged = Object.create(null) as Record<string, Record<string, HydrationHandler>>;

  for (const [id, events] of registrations) {
    const handlers = Object.create(null) as Record<string, HydrationHandler>;

    for (const [event, callbacks] of events) {
      handlers[event] = (domEvent: Event, context: HydrationContext) => {
        for (const callback of callbacks) {
          try {
            callback(domEvent, context);
          } catch (cause) {
            reportHandlerError(cause);
          }
        }
      };
    }

    merged[id] = handlers;
  }

  return merged;
};
