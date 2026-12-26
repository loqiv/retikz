import { hasSceneAnimations } from '../../_animation';
import { HydrationController, createContextBuilder, createLayoutPointProjector } from '../../_hydration';
import type {
  HydrationAnimationControls,
  HydrationContextBuilder,
  HydrationHandlers,
  HydrationTarget,
  Locate,
} from '../../_hydration';
import type { InputRenderRuntimeConfig } from '../config';
import { mergeRenderHandlers } from '../handlers';
import type { SceneRuntimeSnapshot } from '../scene-frame';
import type { SceneIdentityMap } from '../shared';
import { createPublicIdPrimitivePathMap, createSceneIdentityMap, createSemanticOwnerPublicIdMap } from '../shared';
import { groupSvgWaapiElements } from './animation';

/** SVG 帧对应的纯水合绑定描述（不含 DOM 监听生命周期） */
export type SvgHydrationBinding = Readonly<{
  handlers: HydrationHandlers;
  locate: Locate;
  buildContext: HydrationContextBuilder;
}>;

/** 转义属性选择器值（防 id 含引号 / 反斜杠破坏选择器） */
const escapeAttr = (value: string): string => value.replace(/["\\]/g, '\\$&');

/** SVG per-id 动画控制：查 `[data-retikz-id]` + `[data-retikz-animation-owner]` 全部命中元素的 `getAnimations()` */
const createSvgAnimationControls = (
  root: Element,
  defaultId: string,
  resolveAdditionalElements?: (id: string) => ReadonlyArray<Element>,
): HydrationAnimationControls => {
  const animationsFor = (id: string): Array<Animation> => {
    const escaped = escapeAttr(id);
    const elements = new Set<Element>(
      root.querySelectorAll(`[data-retikz-id="${escaped}"],[data-retikz-animation-owner="${escaped}"]`),
    );

    for (const element of resolveAdditionalElements?.(id) ?? []) elements.add(element);
    const out: Array<Animation> = [];
    elements.forEach(element => {
      const getAnimations = (element as Element & { getAnimations?: () => Array<Animation> }).getAnimations;
      if (typeof getAnimations === 'function') out.push(...getAnimations.call(element));
    });

    return out;
  };

  const forEach = (id: string | undefined, fn: (animation: Animation) => void): void => {
    for (const animation of animationsFor(id ?? defaultId)) {
      try {
        fn(animation);
      } catch {
        // infinite track 的 finish() 等会抛 InvalidStateError——逐个 try 隔离，不连累其余动画
      }
    }
  };

  return {
    play: id => forEach(id, animation => animation.play()),
    pause: id => forEach(id, animation => animation.pause()),
    restart: id =>
      forEach(id, animation => {
        animation.cancel();
        animation.play();
      }),
    stop: id => forEach(id, animation => animation.finish()),
    seek: (timeMs, id) =>
      forEach(id, animation => {
        animation.currentTime = timeMs;
      }),
  };
};

/** 构造与当前 SVG DOM、handlers 和动画控制器对应的绑定描述；无回调时返回 `undefined` */
export const buildSvgHydrationBinding = (
  host: SVGSVGElement,
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  elements: SceneIdentityMap<SVGElement>,
): SvgHydrationBinding | undefined => {
  const handlers = mergeRenderHandlers(config);
  if (Object.keys(handlers).length === 0) return undefined;

  const scene = snapshot.scene;
  const targets = new WeakMap<Element, HydrationTarget>();
  const publicIdByOwner = createSemanticOwnerPublicIdMap(snapshot.topology);
  const primitivePathsByPublicId = createPublicIdPrimitivePathMap(snapshot.topology, publicIdByOwner);
  const animationElementsByIdentity = hasSceneAnimations(scene)
    ? createSceneIdentityMap(
        groupSvgWaapiElements(host, snapshot, elements).occurrences.map(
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
        createSvgAnimationControls(host, id, publicId => [...(animationElementsByPublicId.get(publicId) ?? [])]),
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
