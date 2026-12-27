import type { SceneIdentity } from '@retikz/reconciler';

import type { AnimationControls } from '../../../_animation';
import { runBestEffortCleanup, SceneIdentityMap } from '../../../_runtime';
import type { AnimationDiff, DisposableCleanupQueue } from '../../../_runtime';
import { getElementAnimations } from '../dom';
import type { SvgDomRegistry, SvgIdIndex } from '../state';
import { bindWaapiDescriptorHandle, resolveWaapiTriggerElement } from './waapi';

const EMPTY_ELEMENT_SET: ReadonlySet<Element> = new Set();

/** 可在渲染器提交与回滚之间暂停并恢复的 WAAPI 动画控制句柄 */
export type SvgAnimationControl = {
  /** 对外暴露的稳定动画控制器 */
  readonly controls: AnimationControls;
  /** 在事务切换期间预捕获运行态并返回暂停与恢复句柄 */
  readonly prepareSuspend: () => Readonly<{ pause: () => void; resume: () => void }>;
  /** 当前绑定对应的动画目标元素、描述符签名与触发宿主快照列表 */
  readonly targets: ReadonlyArray<
    Readonly<{
      /** 带 `data-retikz-anim` 属性的 SVG 元素 */
      element: Element;
      /** 绑定创建时的 `data-retikz-anim` 属性签名，用于检测几何或布局派生变更 */
      signature: string | null;
      /** 绑定创建时解析出的触发宿主元素，用于检测宿主元素替换 */
      triggerElement: Element;
    }>
  >;
  /** 提交阶段原子切换启用状态的内部门控 */
  readonly gate: { enabled: boolean };
};

/** 已提交 SVG 动画的按身份分组控制集合 */
export type SvgAnimationState = Readonly<{
  /** 聚合场景根与各图元控制器的公开动画控制器 */
  controls: AnimationControls;
  /** 切换聚合句柄有效性；被新提交取代后失活，避免旧句柄误操作或释放已转交当前帧的复用子动画 */
  setActive: (active: boolean) => void;
  /** 返回聚合句柄是否已启动或完成释放 */
  isDisposed: () => boolean;
  /** 单趟收集到的 CSS 动画元素列表（用于跨帧判定能否复用聚合控制器） */
  cssAnimatedElements: ReadonlyArray<Element>;
  /** 场景根镜头动画的控制句柄 */
  root?: SvgAnimationControl;
  /** 各动画图元的独立控制绑定列表 */
  bindings: ReadonlyArray<
    SvgAnimationControl &
      Readonly<{
        /** 图元的稳定场景身份 */
        identity: SceneIdentity;
      }>
  >;
}>;

type InputSvgAnimationState = {
  registry: SvgDomRegistry;
  diff: AnimationDiff;
  previous: SvgAnimationState | undefined;
  preserve: boolean;
  cleanupQueue: DisposableCleanupQueue<AnimationControls>;
};

/** 读取单趟收集的 CSS 动画元素上活跃的 CSS `@keyframes` 动画实例（零 `querySelectorAll`） */
const collectCssAnimations = (
  cssAnimatedElements: ReadonlyArray<Element>,
  waapiElements: ReadonlySet<Element>,
): Array<Animation> => {
  if (cssAnimatedElements.length === 0) return [];
  const seen = new Set<Animation>();
  const animations: Array<Animation> = [];

  for (const element of cssAnimatedElements) {
    const isWaapiElement = waapiElements.has(element);
    for (const animation of getElementAnimations(element)) {
      if (seen.has(animation)) continue;
      const isCssAnimation = 'animationName' in animation && typeof animation.animationName === 'string';
      if (isWaapiElement && !isCssAnimation) continue;
      seen.add(animation);
      animations.push(animation);
    }
  }

  return animations;
};

/** 判断两组元素引用列表是否逐项一致 */
const isElementListEqual = (left: ReadonlyArray<Element>, right: ReadonlyArray<Element>): boolean =>
  left.length === right.length && left.every((element, index) => element === right[index]);

/** 聚合场景根与各图元的 SVG 动画控制器（含 WAAPI 绑定与 CSS 自动播放动画）并管理统一失活与释放生命周期 */
class SvgAnimationGroup {
  readonly controls: AnimationControls;

  private readonly childControls: ReadonlyArray<AnimationControls>;
  private readonly waapiElements: ReadonlySet<Element>;
  private active = true;
  private cleanupStarted = false;
  private cleanupInProgress = false;
  private cleanupComplete = false;

  get time(): number {
    if (!this.active || this.cleanupStarted) return 0;
    if (this.childControls.length > 0) return this.childControls[0].time;
    return Number(this.cssAnimations().at(0)?.currentTime ?? 0);
  }

  get isRunning(): boolean {
    return (
      this.active &&
      !this.cleanupStarted &&
      (this.childControls.some(control => control.isRunning) ||
        this.cssAnimations().some(animation => animation.playState === 'running'))
    );
  }

  constructor(
    private readonly cssAnimatedElements: ReadonlyArray<Element>,
    private readonly children: ReadonlyArray<SvgAnimationControl>,
  ) {
    this.childControls = children.map(child => child.controls);
    this.waapiElements =
      cssAnimatedElements.length === 0
        ? EMPTY_ELEMENT_SET
        : new Set(children.flatMap(child => child.targets.map(target => target.element)));
    const group = this;
    this.controls = Object.freeze({
      play: () => this.play(),
      pause: () => this.pause(),
      seek: timeMs => this.seek(timeMs),
      dispose: () => this.dispose(),
      get time() {
        return group.time;
      },
      get isRunning() {
        return group.isRunning;
      },
    });
  }

  setActive(active: boolean): void {
    this.active = active;
  }

  isDisposed(): boolean {
    return this.cleanupStarted;
  }

  play(): void {
    if (!this.active || this.cleanupStarted) return;
    this.childControls.forEach(control => control.play());
    for (const animation of this.cssAnimations()) animation.play();
  }

  pause(): void {
    if (!this.active || this.cleanupStarted) return;
    this.childControls.forEach(control => control.pause());
    for (const animation of this.cssAnimations()) animation.pause();
  }

  seek(timeMs: number): void {
    if (!this.active || this.cleanupStarted) return;
    this.childControls.forEach(control => control.seek(timeMs));
    for (const animation of this.cssAnimations()) animation.currentTime = timeMs;
  }

  dispose(): void {
    if (!this.active || this.cleanupComplete || this.cleanupInProgress) return;

    this.cleanupStarted = true;
    this.cleanupInProgress = true;

    try {
      this.children.forEach(child => (child.gate.enabled = false));
      runBestEffortCleanup([
        ...this.childControls.map(control => () => control.dispose()),
        () => {
          runBestEffortCleanup(this.cssAnimations().map(animation => () => animation.cancel()));
        },
      ]);
      this.cleanupComplete = true;
    } finally {
      this.cleanupInProgress = false;
    }
  }

  private cssAnimations(): Array<Animation> {
    return collectCssAnimations(this.cssAnimatedElements, this.waapiElements);
  }
}

/** 创建受内部门控保护、支持回滚恢复的 WAAPI 动画控制句柄 */
const createSvgAnimationControl = (
  elements: ReadonlyArray<Element>,
  cleanupQueue: DisposableCleanupQueue<AnimationControls>,
  idIndex: SvgIdIndex,
): SvgAnimationControl => {
  const gate = { enabled: true };
  const bound = bindWaapiDescriptorHandle(elements, () => gate.enabled, { cleanupQueue, idIndex });

  const raw = bound.controls;
  const controls: AnimationControls = Object.freeze({
    play: () => {
      if (gate.enabled) raw.play();
    },
    pause: () => {
      if (gate.enabled) raw.pause();
    },
    seek: timeMs => {
      if (gate.enabled) raw.seek(timeMs);
    },
    dispose: () => {
      gate.enabled = false;
      cleanupQueue.dispose(raw);
    },
    get time() {
      return raw.time;
    },
    get isRunning() {
      return gate.enabled && raw.isRunning;
    },
  });

  let targets: SvgAnimationControl['targets'];
  try {
    targets = elements.map(element => ({
      element,
      signature: element.getAttribute('data-retikz-anim'),
      triggerElement: resolveWaapiTriggerElement(element, idIndex),
    }));
  } catch (cause) {
    gate.enabled = false;
    try {
      cleanupQueue.dispose(raw);
    } catch {
      // 失败 controls 已进入 renderer 级队列；原始异常保持 primary
    }
    throw cause;
  }

  return {
    controls,
    prepareSuspend: bound.prepareSuspend,
    targets,
    gate,
  };
};

/** 判断新绑定是否仍指向完全相同的 DOM 元素、动画签名与触发宿主，且原控制句柄尚未失活 */
const canReuseAnimationControl = (
  existing: SvgAnimationControl,
  elements: ReadonlyArray<Element>,
  idIndex: SvgIdIndex,
): boolean =>
  existing.gate.enabled &&
  existing.targets.length === elements.length &&
  existing.targets.every(
    (target, index) =>
      target.element === elements[index] &&
      target.element.getAttribute('data-retikz-anim') === target.signature &&
      resolveWaapiTriggerElement(target.element, idIndex) === target.triggerElement,
  );

/** 按场景身份增量复用 SVG 动画状态（直接消费单趟收集的 `SvgDomRegistry`，零全树 DOM 扫描） */
export const createSvgAnimationState = (
  input: InputSvgAnimationState,
): Readonly<{
  state: SvgAnimationState;
  created: ReadonlyArray<SvgAnimationControl>;
  retired: ReadonlyArray<SvgAnimationControl>;
}> => {
  const { registry, diff, previous, preserve, cleanupQueue } = input;
  const { idIndex, waapi: grouped, cssAnimatedElements } = registry;
  const previousByIdentity = new SceneIdentityMap(previous?.bindings.map(binding => [binding.identity, binding]) ?? []);
  const changedIdentities = new SceneIdentityMap(diff.changes.map(change => [change.identity, true] as const));
  const created: Array<SvgAnimationControl> = [];

  try {
    const reusedControls = new Set<SvgAnimationControl>();
    const bindings = grouped.occurrences.map(group => {
      const existing = previousByIdentity.get(group.identity);
      if (
        preserve &&
        existing !== undefined &&
        changedIdentities.get(group.identity) === undefined &&
        canReuseAnimationControl(existing, group.elements, idIndex)
      ) {
        reusedControls.add(existing);
        return existing;
      }

      const control = createSvgAnimationControl(group.elements, cleanupQueue, idIndex);
      created.push(control);

      return { identity: group.identity, ...control };
    });

    const root =
      preserve &&
      !diff.rootChanged &&
      previous?.root !== undefined &&
      canReuseAnimationControl(previous.root, grouped.root, idIndex)
        ? previous.root
        : grouped.root.length === 0
          ? undefined
          : createSvgAnimationControl(grouped.root, cleanupQueue, idIndex);
    if (root !== undefined) {
      if (root === previous?.root) reusedControls.add(root);
      else created.push(root);
    }

    const retired = [
      ...(previous?.root === undefined || reusedControls.has(previous.root) ? [] : [previous.root]),
      ...(previous?.bindings.flatMap(binding => (reusedControls.has(binding) ? [] : [binding])) ?? []),
    ];
    const all = [...(root === undefined ? [] : [root]), ...bindings];
    const reuseAggregate =
      preserve &&
      previous !== undefined &&
      !previous.isDisposed() &&
      root === previous.root &&
      isElementListEqual(previous.cssAnimatedElements, cssAnimatedElements) &&
      bindings.length === previous.bindings.length &&
      bindings.every((binding, index) => binding.controls === previous.bindings[index]?.controls);

    const state: SvgAnimationState = reuseAggregate
      ? previous
      : (() => {
          const group = new SvgAnimationGroup(cssAnimatedElements, all);
          return {
            controls: group.controls,
            setActive: (active: boolean) => group.setActive(active),
            isDisposed: () => group.isDisposed(),
            cssAnimatedElements,
            ...(root === undefined ? {} : { root }),
            bindings,
          };
        })();

    return { state, created, retired };
  } catch (cause) {
    try {
      runBestEffortCleanup([...created].reverse().map(control => () => control.controls.dispose()));
    } catch {
      // 失败 controls 已进入 renderer 级队列；setup cause 保持 primary
    }

    throw cause;
  }
};
