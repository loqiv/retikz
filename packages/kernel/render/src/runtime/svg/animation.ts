import type { SceneIdentity } from '@retikz/reconciler';

import type { AnimationControls } from '../../_animation';
import type { SceneAnimationDescriptorDiff } from '../runtime-options';
import { SceneAnimationOccurrenceChangeKind } from '../runtime-options';
import type { SceneRuntimeSnapshot } from '../scene-frame';
import { createSceneIdentityMap, runBestEffortCleanup } from '../shared';
import type { DisposableCleanupQueue, SceneIdentityMap } from '../shared';
import {
  bindWaapiDescriptorElements,
  prepareWaapiSuspension,
  recoverWaapiBindingSetupFailure,
  resolveWaapiTriggerElement,
} from './waapi';

/** 可在 renderer commit / rollback 间失活并恢复的 WAAPI ownership */
export type SvgAnimationControl = Readonly<{
  /** 对外稳定控制器 */
  controls: AnimationControls;
  /** renderer transaction 绕过公开 gate 预捕获原运行态并返回暂停/恢复句柄 */
  prepareSuspend: () => Readonly<{ pause: () => void; resume: () => void }>;
  /** 本 binding 当前对应的实际 descriptor elements */
  elements: ReadonlyArray<Element>;
  /** 本 binding 创建时各元素上已物化的 `data-retikz-anim` 签名，用于检测几何/布局派生变更 */
  signatures: ReadonlyArray<string | null>;
  /** 本 binding 创建时各元素解析出的触发宿主元素，用于检测宿主元素替换 */
  triggerElements: ReadonlyArray<Element>;
  /** commit 原子切换使用的内部可见性门 */
  gate: { enabled: boolean };
}>;

/** 单个 animated occurrence 的 WAAPI ownership */
type SvgAnimationBinding = SvgAnimationControl &
  Readonly<{
    /** occurrence 的稳定 Runtime identity */
    identity: SceneIdentity;
  }>;

/** 一次 committed SVG 动画的分 identity controls 集合 */
export type SvgAnimationState = Readonly<{
  /** 聚合 root 与 occurrence controls 的公开控制器 */
  controls: AnimationControls;
  /** 场景根镜头动画描述的控制接口 */
  root?: SvgAnimationControl;
  /** 各 animated occurrence 的独立 controls */
  bindings: ReadonlyArray<SvgAnimationBinding>;
}>;

/** 创建 SVG WAAPI 动画状态所需的输入参数 */
type CreateSvgAnimationStateInput = Readonly<{
  host: SVGSVGElement;
  snapshot: SceneRuntimeSnapshot;
  elements: SceneIdentityMap<SVGElement>;
  diff: SceneAnimationDescriptorDiff;
  previous: SvgAnimationState | undefined;
  preserve: boolean;
  cleanupQueue: DisposableCleanupQueue<AnimationControls>;
}>;

/** 把 root 与 occurrence controls 聚合为稳定的公开动画控制器 */
const combineSvgAnimationControls = (children: ReadonlyArray<SvgAnimationControl>): AnimationControls => {
  const controls = children.map(child => child.controls);
  let cleanupStarted = false;
  let cleanupInProgress = false;
  let cleanupComplete = false;

  return Object.freeze({
    play: () => {
      if (!cleanupStarted) controls.forEach(control => control.play());
    },
    pause: () => {
      if (!cleanupStarted) controls.forEach(control => control.pause());
    },
    seek: (timeMs: number) => {
      if (!cleanupStarted) controls.forEach(control => control.seek(timeMs));
    },
    dispose: () => {
      if (cleanupComplete || cleanupInProgress) return;

      cleanupStarted = true;
      cleanupInProgress = true;

      try {
        children.forEach(child => (child.gate.enabled = false));
        runBestEffortCleanup(controls.map(control => () => control.dispose()));
        cleanupComplete = true;
      } finally {
        cleanupInProgress = false;
      }
    },
    get time() {
      return controls[0]?.time ?? 0;
    },
    get isRunning() {
      return !cleanupStarted && controls.some(control => control.isRunning);
    },
  });
};

/** 创建受内部 gate 保护、可在 rollback 恢复的 WAAPI control */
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

/** 判断新 binding 是否仍指向完全相同的 materialized descriptor elements、签名与触发宿主 */
const canReuseAnimationControl = (existing: SvgAnimationControl, elements: ReadonlyArray<Element>): boolean =>
  existing.elements.length === elements.length &&
  existing.elements.every(
    (element, index) =>
      element === elements[index] &&
      element.getAttribute('data-retikz-anim') === existing.signatures[index] &&
      resolveWaapiTriggerElement(element) === existing.triggerElements[index],
  );

/** 按 SceneIdentity 归并当前 DOM 中的 WAAPI descriptor elements */
export const groupSvgWaapiElements = (
  host: SVGSVGElement,
  snapshot: SceneRuntimeSnapshot,
  elements: SceneIdentityMap<SVGElement>,
): Readonly<{
  root: ReadonlyArray<Element>;
  occurrences: ReadonlyArray<Readonly<{ identity: SceneIdentity; elements: ReadonlyArray<Element> }>>;
}> => {
  const descriptors = [
    ...(host.matches('[data-retikz-anim]') ? [host] : []),
    ...host.querySelectorAll('[data-retikz-anim]'),
  ];
  const grouped = createSceneIdentityMap<Array<Element>>([]);
  const root: Array<Element> = [];

  for (const descriptor of descriptors) {
    let owner: Readonly<{ identity: SceneIdentity; element: SVGElement }> | undefined;

    const resourceHost = descriptor.getAttribute('data-retikz-animation-owner');
    for (const node of snapshot.topology) {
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
      snapshot.topology.flatMap(node => {
        const owned = grouped.get(node.identity);
        return owned === undefined ? [] : [Object.freeze({ identity: node.identity, elements: Object.freeze(owned) })];
      }),
    ),
  });
};

/** 创建按 SceneIdentity 增量复用的 SVG WAAPI state，并返回事务清理集合 */
export const createSvgAnimationState = (
  input: CreateSvgAnimationStateInput,
): Readonly<{
  state: SvgAnimationState;
  created: ReadonlyArray<SvgAnimationControl>;
  retired: ReadonlyArray<SvgAnimationControl>;
}> => {
  const { host, snapshot, elements, diff, previous, preserve, cleanupQueue } = input;
  const grouped = groupSvgWaapiElements(host, snapshot, elements);
  const previousByIdentity = createSceneIdentityMap(
    previous?.bindings.map(binding => [binding.identity, binding]) ?? [],
  );
  const changeByIdentity = createSceneIdentityMap(
    diff.occurrences.map(change => [change.identity, change.kind] as const),
  );
  const created: Array<SvgAnimationControl> = [];

  try {
    const reusedControls = new Set<SvgAnimationControl>();
    const bindings = grouped.occurrences.map(group => {
      const existing = previousByIdentity.get(group.identity);
      if (
        preserve &&
        existing !== undefined &&
        (changeByIdentity.get(group.identity) ?? SceneAnimationOccurrenceChangeKind.Unchanged) ===
          SceneAnimationOccurrenceChangeKind.Unchanged &&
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

    return Object.freeze({
      state: Object.freeze({
        controls: reuseAggregate ? previous.controls : combineSvgAnimationControls(all),
        ...(root === undefined ? {} : { root }),
        bindings,
      }),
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
