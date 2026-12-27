import { isSceneIdentityEqual } from '@retikz/reconciler';

import { isDomNode } from '../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../error';
import type { RenderMode } from '../runtime';
import type { HydrationContextBuilder, HydrationContext } from './context';
import { noopAnimationControls } from './context';
import type { ElementHandlers, HydrationHandlers, Locate, HydrationTarget } from './events';
import { EVENT_DOM_TYPE, RetikzEvent } from './events';
import { createHydrationSetupError } from './setup';

/** `HydrationController.update` 接受的增量更新输入 */
export type HydrationUpdateInput = Readonly<{
  /** 新的事件回调注册表；省略时保留当前回调表 */
  handlers?: HydrationHandlers;
  /** 新的命中定位函数；省略时保留当前定位函数 */
  locate?: Locate;
  /** 新的上下文构造器；显式传 `undefined` 时回退最小上下文，省略时保留当前构造器 */
  buildContext?: HydrationContextBuilder;
}>;

/** 收集 handlers 注册表中实际用到的 RetikzEvent 集合（决定要在 root 上挂哪些 DOM listener） */
const collectUsedEvents = (handlers: HydrationHandlers): Set<RetikzEvent> => {
  const used = new Set<RetikzEvent>();

  for (const id of Object.keys(handlers)) {
    for (const name of Object.keys(handlers[id]) as Array<RetikzEvent>) {
      if (handlers[id][name] !== undefined) used.add(name);
    }
  }

  return used;
};

const publicIdOf = (target: string | HydrationTarget | null): string | null =>
  typeof target === 'string' ? target : (target?.publicId ?? null);

const hydrationTargetEquals = (
  left: string | HydrationTarget | null,
  right: string | HydrationTarget | null,
): boolean => {
  if (typeof left === 'string' || typeof right === 'string') return left === right;
  if (left === null || right === null) return left === right;
  return isSceneIdentityEqual(left.semanticOwner, right.semanticOwner);
};

/** 判断 root 是否为可挂 pointerleave/pointerout 的 EventTarget（dispatcher 只需 addEventListener，故恒成立） */
const hasContains = (target: EventTarget): target is Node => typeof (target as Partial<Node>).contains === 'function';

/** 按事件集拆分为直接委托事件集合与悬停合成状态标志 */
const classifyUsedEvents = (
  used: ReadonlySet<RetikzEvent>,
): Readonly<{ direct: Set<RetikzEvent>; hasMove: boolean; needsHover: boolean }> => {
  const hasMove = used.has(RetikzEvent.PointerMove);
  const needsHover = used.has(RetikzEvent.PointerEnter) || used.has(RetikzEvent.PointerLeave);
  const direct = new Set<RetikzEvent>();

  for (const name of used) {
    if (name === RetikzEvent.PointerEnter || name === RetikzEvent.PointerLeave) continue;
    if (name === RetikzEvent.PointerMove && needsHover) continue;
    direct.add(name);
  }

  return { direct, hasMove, needsHover };
};

/** 尽力执行一组 teardown；成功项移除，失败项保留，并抛出首个错误 */
const flushTeardowns = (teardowns: Array<() => void>, reverse = false): void => {
  const pending = reverse ? [...teardowns].reverse() : [...teardowns];
  let failed = false;
  let firstCause: unknown;

  for (const teardown of pending) {
    try {
      teardown();
      const index = teardowns.indexOf(teardown);
      if (index !== -1) teardowns.splice(index, 1);
    } catch (cause) {
      if (!failed) {
        failed = true;
        firstCause = cause;
      }
    }
  }

  if (failed) throw firstCause;
};

/**
 * 交互水合控制器：在根容器上委托事件、支持按事件类型集合增量更新并在释放时清理全部监听
 * @description `pointerEnter` 与 `pointerLeave` 按元素归属通过 `pointermove` + 离场事件统一合成；`update()` 在事件类型集合未变时
 *   不重绑 DOM 监听器且保留当前悬停目标，避免重渲染导致重复触发 `pointerEnter`。所有回调统一接收 `(event, context)`
 */
export class HydrationController {
  /**
   * 增量更新事件回调、定位器或上下文构造器
   * @description 仅按实际增删的事件类型同步根级 DOM 监听；事件类型集合不变时不触碰 DOM 且保留悬停态。
   *   新增监听失败时回滚本次新增项并保留原始异常；已释放的控制器拒绝更新
   */
  readonly update: (next: HydrationUpdateInput) => void;
  /** 解绑全部已注册的根级事件监听器；失败的清理项会保留供后续重试 */
  readonly dispose: () => void;

  private readonly root: EventTarget;
  private readonly renderer: RenderMode;
  private readonly directListeners = new Map<RetikzEvent, () => void>();
  private readonly hoverListeners = new Map<'pointermove' | 'pointerleave' | 'pointerout', () => void>();
  private readonly failedTeardowns: Array<() => void> = [];

  private handlers: HydrationHandlers;
  private locate: Locate;
  private buildContext: HydrationContextBuilder | undefined;
  private hasMove = false;
  private lastTarget: string | HydrationTarget | null = null;
  private isDisposed = false;

  constructor(
    root: EventTarget,
    handlers: HydrationHandlers,
    locate: Locate,
    buildContext?: HydrationContextBuilder,
    renderer: RenderMode = 'svg',
  ) {
    this.root = root;
    this.handlers = handlers;
    this.locate = locate;
    this.buildContext = buildContext;
    this.renderer = renderer;
    this.update = this.#applyUpdate.bind(this);
    this.dispose = this.#disposeController.bind(this);

    const { direct, hasMove, needsHover } = classifyUsedEvents(collectUsedEvents(handlers));
    this.hasMove = hasMove;
    this.attachInitialListeners(direct, needsHover);
  }

  #applyUpdate(next: HydrationUpdateInput): void {
    if (this.isDisposed) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Hydration controller is disposed');
    }

    const nextHandlers = next.handlers ?? this.handlers;
    const nextLocate = next.locate ?? this.locate;
    const nextBuildContext = 'buildContext' in next ? next.buildContext : this.buildContext;
    const {
      direct: nextDirect,
      hasMove: nextHasMove,
      needsHover: nextNeedsHover,
    } = classifyUsedEvents(collectUsedEvents(nextHandlers));

    // 1. 先清理历史遗留失败项；若仍失败则中止本次更新，避免同事件重复分发
    flushTeardowns(this.failedTeardowns);

    // 2. 先增量挂载新增的直接事件与悬停监听（失败时仅回滚本次新增项，完好保留既有绑定）
    const addedDirect: Array<RetikzEvent> = [];
    const addedHover: Array<'pointermove' | 'pointerleave' | 'pointerout'> = [];
    const addedTeardowns: Array<() => void> = [];

    try {
      for (const name of nextDirect) {
        if (this.directListeners.has(name)) continue;
        const teardown = this.attachDirectListener(name, addedTeardowns);
        this.directListeners.set(name, teardown);
        addedDirect.push(name);
      }

      if (nextNeedsHover && this.hoverListeners.size < 3) {
        this.attachMissingHoverListeners(addedHover, addedTeardowns);
      }
    } catch (cause) {
      for (const name of addedDirect) this.directListeners.delete(name);
      for (const domType of addedHover) this.hoverListeners.delete(domType);
      if (this.hoverListeners.size === 0) this.lastTarget = null;

      try {
        flushTeardowns(addedTeardowns, true);
      } catch (cleanupCause) {
        this.failedTeardowns.push(...addedTeardowns);
        throw createHydrationSetupError(cause, cleanupCause, this);
      }

      throw cause;
    }

    // 监听注册期间若发生同步 dispose，立即回收本次刚挂载的监听并中止提交
    if (this.hasBeenDisposed()) {
      for (const name of addedDirect) this.directListeners.delete(name);
      for (const domType of addedHover) this.hoverListeners.delete(domType);
      if (this.hoverListeners.size === 0) this.lastTarget = null;
      flushTeardowns(addedTeardowns, true);
      return;
    }

    // 3. 移除不再需要的直接事件与悬停监听（卸载失败的项保留在表内，避免重复注册）
    let removalFailed = false;
    let firstRemovalError: unknown;

    for (const [name, teardown] of [...this.directListeners]) {
      if (nextDirect.has(name)) continue;
      try {
        teardown();
        this.directListeners.delete(name);
      } catch (cause) {
        if (!removalFailed) {
          removalFailed = true;
          firstRemovalError = cause;
        }
      }
    }

    if (!nextNeedsHover && this.hoverListeners.size > 0) {
      for (const [domType, teardown] of [...this.hoverListeners]) {
        try {
          teardown();
          this.hoverListeners.delete(domType);
        } catch (cause) {
          if (!removalFailed) {
            removalFailed = true;
            firstRemovalError = cause;
          }
        }
      }

      if (this.hoverListeners.size === 0) this.lastTarget = null;
    }

    if (removalFailed) throw firstRemovalError;

    // 4. 原子切换内存引用（同事件集路径零 DOM 操作，保留悬停态 lastTarget）
    this.handlers = nextHandlers;
    this.locate = nextLocate;
    this.buildContext = nextBuildContext;
    this.hasMove = nextHasMove;
  }

  #disposeController(): void {
    this.isDisposed = true;
    this.lastTarget = null;

    let failed = false;
    let firstCause: unknown;

    for (const [name, teardown] of [...this.directListeners]) {
      try {
        teardown();
        this.directListeners.delete(name);
      } catch (cause) {
        if (!failed) {
          failed = true;
          firstCause = cause;
        }
      }
    }

    for (const [domType, teardown] of [...this.hoverListeners]) {
      try {
        teardown();
        this.hoverListeners.delete(domType);
      } catch (cause) {
        if (!failed) {
          failed = true;
          firstCause = cause;
        }
      }
    }

    try {
      flushTeardowns(this.failedTeardowns);
    } catch (cause) {
      if (!failed) {
        failed = true;
        firstCause = cause;
      }
    }

    if (failed) throw firstCause;

    this.handlers = {};
    this.locate = () => null;
    this.buildContext = undefined;
  }

  // 外部 DOM 注册返回后重新读取 dispose 状态（防止同步重入被 TS 误判为常量 false）
  private hasBeenDisposed(): boolean {
    return this.isDisposed;
  }

  private invoke(id: string | null, name: RetikzEvent, event: Event): void {
    if (id === null || !Object.hasOwn(this.handlers, id)) return;

    const handler: ElementHandlers[RetikzEvent] = this.handlers[id][name];
    if (handler === undefined) return;

    const context: HydrationContext = this.buildContext
      ? this.buildContext(event, id)
      : {
          id,
          renderer: this.renderer,
          element: null,
          root: this.root as Element,
          point: null,
          animation: noopAnimationControls,
        };
    handler(event, context);
  }

  private registerListener(
    domType: string,
    listener: (event: Event) => void,
    rollbackLog: Array<() => void>,
  ): () => void {
    const teardown = (): void => {
      this.root.removeEventListener(domType, listener);
    };
    // 先登记 teardown 再调用 addEventListener，防止挂载后抛错导致监听泄漏
    rollbackLog.push(teardown);
    this.root.addEventListener(domType, listener);
    return teardown;
  }

  private attachDirectListener(name: RetikzEvent, rollbackLog: Array<() => void>): () => void {
    return this.registerListener(
      EVENT_DOM_TYPE[name],
      event => this.invoke(publicIdOf(this.locate(event)), name, event),
      rollbackLog,
    );
  }

  private attachMissingHoverListeners(
    addedHover: Array<'pointermove' | 'pointerleave' | 'pointerout'>,
    rollbackLog: Array<() => void>,
  ): void {
    // pointermove：按 semantic owner 比较当前 target；变化时旧 public id fire leave、新 public id fire enter，各一次
    // 先推进 lastTarget 再 invoke，避免 callback 抛出污染命中配对
    const onMove = (event: Event): void => {
      const currentTarget = this.locate(event);
      const currentId = publicIdOf(currentTarget);
      if (this.hasMove) this.invoke(currentId, RetikzEvent.PointerMove, event);
      if (hydrationTargetEquals(currentTarget, this.lastTarget)) return;

      const previousId = publicIdOf(this.lastTarget);
      this.lastTarget = currentTarget;
      if (previousId !== null) this.invoke(previousId, RetikzEvent.PointerLeave, event);
      if (currentId !== null) this.invoke(currentId, RetikzEvent.PointerEnter, event);
    };

    const leaveWhole = (event: Event): void => {
      if (this.lastTarget === null) return;

      const previousId = publicIdOf(this.lastTarget);
      this.lastTarget = null;
      if (previousId === null) return;

      this.invoke(previousId, RetikzEvent.PointerLeave, event);
    };

    const onOut = (event: Event): void => {
      const related = (event as MouseEvent).relatedTarget;
      const stillInside =
        related !== null &&
        hasContains(this.root) &&
        isDomNode(related, this.root) &&
        (this.root === related || this.root.contains(related));
      if (!stillInside) leaveWhole(event);
    };

    const slots: ReadonlyArray<readonly ['pointermove' | 'pointerleave' | 'pointerout', (event: Event) => void]> = [
      ['pointermove', onMove],
      // pointerleave 不冒泡、只在指针真正离开 root 时触发——最干净的「离开整图」信号
      ['pointerleave', leaveWhole],
      // 退化兜底：某些环境 pointerleave 缺失，用 pointerout 且 relatedTarget 落在 root 外判定离开整图
      ['pointerout', onOut],
    ];

    for (const [domType, listener] of slots) {
      if (this.hoverListeners.has(domType)) continue;
      const teardown = this.registerListener(domType, listener, rollbackLog);
      this.hoverListeners.set(domType, teardown);
      addedHover.push(domType);
    }
  }

  private attachInitialListeners(direct: ReadonlySet<RetikzEvent>, needsHover: boolean): void {
    const attachedLog: Array<() => void> = [];

    try {
      for (const name of direct) {
        const teardown = this.attachDirectListener(name, attachedLog);
        this.directListeners.set(name, teardown);
      }

      if (needsHover) this.attachMissingHoverListeners([], attachedLog);
    } catch (cause) {
      this.directListeners.clear();
      this.hoverListeners.clear();
      this.isDisposed = true;

      try {
        flushTeardowns(attachedLog, true);
      } catch (cleanupCause) {
        this.failedTeardowns.push(...attachedLog);
        throw createHydrationSetupError(cause, cleanupCause, this);
      }

      throw cause;
    }
  }
}

/**
 * 创建交互水合控制器，在根容器上委托事件并按命中元素分发给对应回调
 * @param root 挂载根级监听器的容器目标
 * @param handlers 按元素 ID 索引的事件回调表
 * @param locate 将原生事件定位到命中元素 ID 或运行时目标的函数
 * @param buildContext 可选的上下文构造器；省略时回退为最小上下文
 * @param renderer 当前渲染后端模式，默认 `'svg'`（仅在最小降级上下文中填入 `context.renderer`）
 * @returns 支持增量更新与释放的 `HydrationController` 实例
 * @throws 监听器注册失败时回滚已注册项并抛出原始异常；若回滚清理同时失败，抛出 `RetikzRenderError`
 */
export const createHydrationController = (
  root: EventTarget,
  handlers: HydrationHandlers,
  locate: Locate,
  buildContext?: HydrationContextBuilder,
  renderer: RenderMode = 'svg',
): HydrationController => new HydrationController(root, handlers, locate, buildContext, renderer);
