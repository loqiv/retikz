import { HydrationController, createContextBuilder, createLayoutPointProjector } from '../../_hydration';
import type {
  HydrationAnimationControls,
  HydrationContextBuilder,
  HydrationHandlers,
  HydrationTarget,
  Locate,
} from '../../_hydration';
import {
  createPublicIdPrimitivePathMap,
  createSemanticOwnerPublicIdMap,
  mergeRenderHandlers,
  SceneIdentityMap,
} from '../_shared';
import type { InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../_shared';
import { groupSvgWaapiElements } from './animation';

/** SVG 帧对应的纯水合绑定描述（不含 DOM 监听生命周期） */
export type SvgHydrationBinding = Readonly<{
  handlers: HydrationHandlers;
  locate: Locate;
  buildContext: HydrationContextBuilder;
}>;

/** SVG per-id 动画控制：查 `[data-retikz-id]` + `[data-retikz-animation-owner]` 全部命中元素的 `getAnimations()` */
const createSvgAnimationControls = (
  root: Element,
  defaultId: string,
  stoppedByElement: WeakMap<Element, Set<Animation>>,
  resolveAdditionalElements?: (id: string) => ReadonlyArray<Element>,
): HydrationAnimationControls => {
  const animationsFor = (id: string, includeStopped: boolean): Array<readonly [Element, Animation]> => {
    const escaped = id.replace(/["\\]/g, '\\$&');
    const elements = new Set<Element>(
      root.querySelectorAll(`[data-retikz-id="${escaped}"],[data-retikz-animation-owner="${escaped}"]`),
    );

    for (const element of resolveAdditionalElements?.(id) ?? []) elements.add(element);
    const seen = new Set<Animation>();
    const out: Array<readonly [Element, Animation]> = [];
    const append = (element: Element, animation: Animation): void => {
      if (seen.has(animation)) return;
      seen.add(animation);
      out.push([element, animation]);
    };

    elements.forEach(element => {
      const getAnimations = (element as Element & { getAnimations?: () => Array<Animation> }).getAnimations;
      if (typeof getAnimations === 'function') {
        for (const animation of getAnimations.call(element)) append(element, animation);
      }
      if (includeStopped) {
        for (const animation of stoppedByElement.get(element) ?? []) append(element, animation);
      }
    });

    return out;
  };

  const rememberStopped = (element: Element, animation: Animation): void => {
    const remembered = stoppedByElement.get(element) ?? new Set<Animation>();
    remembered.add(animation);
    stoppedByElement.set(element, remembered);
  };

  const forgetStopped = (element: Element, animation: Animation): void => {
    const remembered = stoppedByElement.get(element);
    if (remembered === undefined) return;
    remembered.delete(animation);
    if (remembered.size === 0) stoppedByElement.delete(element);
  };

  const forEach = (
    id: string | undefined,
    includeStopped: boolean,
    fn: (animation: Animation, element: Element) => void,
  ): void => {
    for (const [element, animation] of animationsFor(id ?? defaultId, includeStopped)) {
      try {
        fn(animation, element);
      } catch {
        // 隔离单个动画异常，避免影响其余命中动画
      }
    }
  };

  return {
    play: id =>
      forEach(id, true, (animation, element) => {
        animation.play();
        forgetStopped(element, animation);
      }),
    pause: id => forEach(id, false, animation => animation.pause()),
    restart: id =>
      forEach(id, true, (animation, element) => {
        animation.cancel();
        animation.play();
        forgetStopped(element, animation);
      }),
    stop: id =>
      forEach(id, true, (animation, element) => {
        rememberStopped(element, animation);
        animation.cancel();
      }),
    seek: (timeMs, id) =>
      forEach(id, true, (animation, element) => {
        animation.currentTime = timeMs;
        forgetStopped(element, animation);
      }),
  };
};

/** 构造与当前 SVG DOM、handlers 和动画控制器对应的绑定描述；无回调时返回 `undefined` */
export const buildSvgHydrationBinding = (input: {
  host: SVGSVGElement;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  elements: SceneIdentityMap<SVGElement>;
  hasAnimations: boolean;
}): SvgHydrationBinding | undefined => {
  const { host, snapshot, config, elements, hasAnimations } = input;
  const handlers = mergeRenderHandlers(config.handlerContributions);
  if (Object.keys(handlers).length === 0) return undefined;

  const scene = snapshot.scene;
  const targets = new WeakMap<Element, HydrationTarget>();
  const publicIdByOwner = createSemanticOwnerPublicIdMap(snapshot.topology);
  const primitivePathsByPublicId = createPublicIdPrimitivePathMap(snapshot.topology, publicIdByOwner);
  const animationElementsByIdentity = hasAnimations
    ? new SceneIdentityMap(
        groupSvgWaapiElements(host, snapshot.topology, elements).occurrences.map(
          group => [group.identity, group.elements] as const,
        ),
      )
    : undefined;
  const animationElementsByPublicId = new Map<string, Set<Element>>();

  for (const node of snapshot.topology) {
    const element = elements.get(node.identity);
    if (element === undefined) continue;

    const publicId = node.publicId ?? publicIdByOwner.get(node.semanticOwner);
    targets.set(
      element,
      Object.freeze({
        identity: node.identity,
        semanticOwner: node.semanticOwner,
        ...(publicId === undefined ? {} : { publicId }),
      }),
    );
    if (publicId !== undefined) {
      const owned = animationElementsByPublicId.get(publicId) ?? new Set<Element>();
      owned.add(element);

      if (animationElementsByIdentity !== undefined) {
        for (const descriptor of animationElementsByIdentity.get(node.identity) ?? []) owned.add(descriptor);
      }
      animationElementsByPublicId.set(publicId, owned);
    }
  }

  // 从事件 target 上溯到会话拓扑已索引的 occurrence 元素
  const locateElement = (event: Event): Element | null => {
    let element = event.target instanceof Element ? event.target : null;

    while (element !== null) {
      if (targets.has(element)) return element;
      if (element === host) return null;
      element = element.parentElement;
    }

    return null;
  };

  const stoppedByElement = new WeakMap<Element, Set<Animation>>();

  return Object.freeze({
    handlers,
    locate: event => {
      const element = locateElement(event);
      return element === null ? null : (targets.get(element) ?? null);
    },
    buildContext: createContextBuilder({
      renderer: 'svg',
      root: host,
      scene,
      resolvePrimitivePaths: id => primitivePathsByPublicId.get(id),
      resolveElement: locateElement,
      resolvePoint: createLayoutPointProjector(host, scene.layout),
      makeAnimation: id =>
        createSvgAnimationControls(host, id, stoppedByElement, publicId => [
          ...(animationElementsByPublicId.get(publicId) ?? []),
        ]),
    }),
  });
};

/** 首次存在回调时创建控制器，已有控制器时原地增量更新（空绑定清掉全部监听） */
export const applySvgHydration = (
  existing: HydrationController | undefined,
  host: SVGSVGElement,
  binding: SvgHydrationBinding | undefined,
): HydrationController | undefined => {
  if (existing !== undefined) {
    existing.update(binding ?? { handlers: {} });
    return existing;
  }

  if (binding === undefined) return undefined;
  return new HydrationController(host, binding.handlers, binding.locate, binding.buildContext, 'svg');
};
