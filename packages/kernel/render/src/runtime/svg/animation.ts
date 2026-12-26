import type { SceneIdentity, SceneOccurrence } from '@retikz/reconciler';

import type { AnimationControls } from '../../_animation';
import { runBestEffortCleanup, SceneIdentityMap } from '../_shared';
import type { AnimationDiff, DisposableCleanupQueue, SceneRuntimeSnapshot } from '../_shared';
import {
  bindWaapiDescriptorElements,
  prepareWaapiSuspension,
  recoverWaapiBindingSetupFailure,
  resolveWaapiTriggerElement,
} from './waapi';

/** 可在渲染器提交与回滚之间暂停并恢复的 WAAPI 动画控制句柄 */
export type SvgAnimationControl = Readonly<{
  /** 对外暴露的稳定动画控制器 */
  controls: AnimationControls;
  /** 在事务切换期间预捕获运行态并返回暂停与恢复句柄 */
  prepareSuspend: () => Readonly<{ pause: () => void; resume: () => void }>;
  /** 当前绑定对应的带动画描述属性的元素列表 */
  elements: ReadonlyArray<Element>;
  /** 绑定创建时各元素的 `data-retikz-anim` 签名，用于检测几何或布局派生变更 */
  signatures: ReadonlyArray<string | null>;
  /** 绑定创建时各元素解析出的触发宿主元素，用于检测宿主元素替换 */
  triggerElements: ReadonlyArray<Element>;
  /** 提交阶段原子切换启用状态的内部门控 */
  gate: { enabled: boolean };
}>;

/** 单个动画图元的 WAAPI 控制绑定 */
type SvgAnimationBinding = SvgAnimationControl &
  Readonly<{
    /** 图元的稳定场景身份 */
    identity: SceneIdentity;
  }>;

/** 已提交 SVG 动画的按身份分组控制集合 */
export type SvgAnimationState = Readonly<{
  /** 聚合场景根与各图元控制器的公开动画控制器 */
  controls: AnimationControls;
  /** 切换聚合句柄有效性；被新提交取代后失活，避免旧句柄误操作或释放已转交当前帧的复用子动画 */
  setActive: (active: boolean) => void;
  /** 场景根镜头动画的控制句柄 */
  root?: SvgAnimationControl;
  /** 各动画图元的独立控制绑定列表 */
  bindings: ReadonlyArray<SvgAnimationBinding>;
}>;

/** 创建 SVG WAAPI 动画状态所需的输入参数 */
type CreateSvgAnimationStateInput = Readonly<{
  host: SVGSVGElement;
  snapshot: SceneRuntimeSnapshot;
  elements: SceneIdentityMap<SVGElement>;
  diff: AnimationDiff;
  previous: SvgAnimationState | undefined;
  preserve: boolean;
  cleanupQueue: DisposableCleanupQueue<AnimationControls>;
}>;

/** 聚合场景根与各图元的 SVG 动画控制器并管理统一失活与释放生命周期 */
class SvgAnimationGroup {
  readonly controls: AnimationControls;

  private readonly childControls: ReadonlyArray<AnimationControls>;
  private active = true;
  private cleanupStarted = false;
  private cleanupInProgress = false;
  private cleanupComplete = false;

  get time(): number {
    return this.active && !this.cleanupStarted ? (this.childControls[0]?.time ?? 0) : 0;
  }

  get isRunning(): boolean {
    return this.active && !this.cleanupStarted && this.childControls.some(control => control.isRunning);
  }

  constructor(private readonly children: ReadonlyArray<SvgAnimationControl>) {
    this.childControls = children.map(child => child.controls);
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

  play(): void {
    if (this.active && !this.cleanupStarted) this.childControls.forEach(control => control.play());
  }

  pause(): void {
    if (this.active && !this.cleanupStarted) this.childControls.forEach(control => control.pause());
  }

  seek(timeMs: number): void {
    if (this.active && !this.cleanupStarted) this.childControls.forEach(control => control.seek(timeMs));
  }

  dispose(): void {
    if (!this.active || this.cleanupComplete || this.cleanupInProgress) return;

    this.cleanupStarted = true;
    this.cleanupInProgress = true;

    try {
      this.children.forEach(child => (child.gate.enabled = false));
      runBestEffortCleanup(this.childControls.map(control => () => control.dispose()));
      this.cleanupComplete = true;
    } finally {
      this.cleanupInProgress = false;
    }
  }
}

/** 创建受内部门控保护、支持回滚恢复的 WAAPI 动画控制句柄 */
const createSvgAnimationControl = (
  elements: ReadonlyArray<Element>,
  cleanupQueue: DisposableCleanupQueue<AnimationControls>,
): SvgAnimationControl => {
  const gate = { enabled: true };
  let raw: AnimationControls;

  try {
    raw = bindWaapiDescriptorElements(elements, () => gate.enabled);
  } catch (cause) {
    const setupFailure = recoverWaapiBindingSetupFailure(cause);
    if (setupFailure !== undefined) {
      cleanupQueue.retain(setupFailure.controls);
      throw setupFailure.cause;
    }

    throw cause;
  }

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

  const signatures = Object.freeze(elements.map(element => element.getAttribute('data-retikz-anim')));
  const triggerElements = Object.freeze(elements.map(resolveWaapiTriggerElement));

  return Object.freeze({
    controls,
    prepareSuspend: () => prepareWaapiSuspension(raw),
    elements: Object.freeze([...elements]),
    signatures,
    triggerElements,
    gate,
  });
};

/** 判断新绑定是否仍指向完全相同的 DOM 元素、动画签名与触发宿主 */
const canReuseAnimationControl = (existing: SvgAnimationControl, elements: ReadonlyArray<Element>): boolean =>
  existing.elements.length === elements.length &&
  existing.elements.every(
    (element, index) =>
      element === elements[index] &&
      element.getAttribute('data-retikz-anim') === existing.signatures[index] &&
      resolveWaapiTriggerElement(element) === existing.triggerElements[index],
  );

/** 按场景身份归并当前 SVG DOM 中带 `data-retikz-anim` 属性的元素 */
export const groupSvgWaapiElements = (
  host: SVGSVGElement,
  topology: ReadonlyArray<SceneOccurrence>,
  elements: SceneIdentityMap<SVGElement>,
): Readonly<{
  root: ReadonlyArray<Element>;
  occurrences: ReadonlyArray<Readonly<{ identity: SceneIdentity; elements: ReadonlyArray<Element> }>>;
}> => {
  const descriptors = [
    ...(host.matches('[data-retikz-anim]') ? [host] : []),
    ...host.querySelectorAll('[data-retikz-anim]'),
  ];
  const grouped = new SceneIdentityMap<Array<Element>>();
  const root: Array<Element> = [];

  for (const descriptor of descriptors) {
    let owner: Readonly<{ identity: SceneIdentity; element: SVGElement }> | undefined;

    const resourceHost = descriptor.getAttribute('data-retikz-animation-owner');
    for (const node of topology) {
      const occurrence = elements.get(node.identity);
      if (occurrence === undefined) continue;
      if (resourceHost !== null && resourceHost === node.publicId) {
        owner = { identity: node.identity, element: occurrence };
        break;
      }
      if (occurrence !== descriptor && !occurrence.contains(descriptor)) continue;
      if (owner === undefined || owner.element.contains(occurrence))
        owner = { identity: node.identity, element: occurrence };
    }

    if (owner === undefined) {
      root.push(descriptor);
      continue;
    }

    const owned = grouped.get(owner.identity) ?? [];
    owned.push(descriptor);
    grouped.set(owner.identity, owned);
  }

  return Object.freeze({
    root: Object.freeze(root),
    occurrences: Object.freeze(
      topology.flatMap(node => {
        const owned = grouped.get(node.identity);
        return owned === undefined ? [] : [Object.freeze({ identity: node.identity, elements: Object.freeze(owned) })];
      }),
    ),
  });
};

/** 按场景身份增量复用 SVG WAAPI 动画状态，并返回新建与待退役的控制句柄列表 */
export const createSvgAnimationState = (
  input: CreateSvgAnimationStateInput,
): Readonly<{
  state: SvgAnimationState;
  created: ReadonlyArray<SvgAnimationControl>;
  retired: ReadonlyArray<SvgAnimationControl>;
}> => {
  const { host, snapshot, elements, diff, previous, preserve, cleanupQueue } = input;
  const grouped = groupSvgWaapiElements(host, snapshot.topology, elements);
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
        canReuseAnimationControl(existing, group.elements)
      ) {
        reusedControls.add(existing);
        return existing;
      }

      const control = createSvgAnimationControl(group.elements, cleanupQueue);
      created.push(control);

      return Object.freeze({ identity: group.identity, ...control });
    });

    const root =
      preserve &&
      !diff.rootChanged &&
      previous?.root !== undefined &&
      canReuseAnimationControl(previous.root, grouped.root)
        ? previous.root
        : grouped.root.length === 0
          ? undefined
          : createSvgAnimationControl(grouped.root, cleanupQueue);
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
      previous !== undefined &&
      root === previous.root &&
      bindings.length === previous.bindings.length &&
      bindings.every((binding, index) => binding.controls === previous.bindings[index]?.controls);

    const state: SvgAnimationState = reuseAggregate
      ? previous
      : (() => {
          const group = new SvgAnimationGroup(all);
          return Object.freeze({
            controls: group.controls,
            setActive: (active: boolean) => group.setActive(active),
            ...(root === undefined ? {} : { root }),
            bindings,
          });
        })();

    return Object.freeze({
      state,
      created: Object.freeze(created),
      retired: Object.freeze(retired),
    });
  } catch (cause) {
    try {
      runBestEffortCleanup([...created].reverse().map(control => () => control.controls.dispose()));
    } catch {
      // 失败 controls 已进入 renderer 级队列；setup cause 保持 primary
    }

    throw cause;
  }
};
