import { encodePropertyPath } from '@retikz/foundation';

import { createContextBuilder, createLayoutPointProjector } from '../../_hydration';
import type { HydrationAnimationControls, HydrationTarget } from '../../_hydration';
import { isDomElement } from '../../_shared';
import {
  createPublicIdPrimitivePathMap,
  createSemanticOwnerPublicIdMap,
  mergeRenderHandlers,
  SceneIdentityMap,
} from '../_shared';
import type { InputRenderRuntimeConfig, RuntimeHydrationBinding, SceneRuntimeSnapshot } from '../_shared';
import type { GroupedSvgWaapiElements } from './animation';
import { groupSvgWaapiElements } from './animation';

/** 转义 CSS 双引号属性选择器字符串中的特殊字符与控制字符 */
const escapeCssAttributeValue = (value: string): string => {
  let escaped = '';
  for (let index = 0; index < value.length; index += 1) {
    const ch = value[index];
    const code = value.charCodeAt(index);
    if (ch === '"' || ch === '\\') escaped += `\\${ch}`;
    else if (code <= 0x1f || code === 0x7f) escaped += `\\${code.toString(16)} `;
    else escaped += ch;
  }
  return escaped;
};

/** SVG per-id 动画控制：查 `[data-retikz-id]` + `[data-retikz-animation-owner]` 全部命中元素的 `getAnimations()` */
const createSvgAnimationControls = (
  root: Element,
  defaultId: string,
  stoppedByElement: WeakMap<Element, Set<Animation>>,
  resolveAdditionalElements?: (id: string) => ReadonlyArray<Element>,
): HydrationAnimationControls => {
  const animationsFor = (id: string, includeStopped: boolean): Array<readonly [Element, Animation]> => {
    const escaped = escapeCssAttributeValue(id);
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
  groupedWaapi?: GroupedSvgWaapiElements;
}): RuntimeHydrationBinding | undefined => {
  const { host, snapshot, config, elements, hasAnimations, groupedWaapi } = input;
  const handlers = mergeRenderHandlers(config.handlerContributions);
  if (Object.keys(handlers).length === 0) return undefined;

  const scene = snapshot.scene;
  const targets = new WeakMap<Element, HydrationTarget>();
  const publicIdByOwner = createSemanticOwnerPublicIdMap(snapshot.topology);
  const primitivePathsByPublicId = createPublicIdPrimitivePathMap(snapshot.topology, publicIdByOwner);
  const topologyByPath = new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  const resolveEffectivePublicId = (node: (typeof snapshot.topology)[number]): string | undefined => {
    let publicId = node.publicId ?? publicIdByOwner.get(node.semanticOwner);
    for (let length = node.primitivePath.length - 2; publicId === undefined && length > 0; length -= 2) {
      const parent = topologyByPath.get(encodePropertyPath(node.primitivePath.slice(0, length)));
      if (parent !== undefined) publicId = parent.publicId ?? publicIdByOwner.get(parent.semanticOwner);
    }
    return publicId;
  };
  const animationElementsByIdentity = hasAnimations
    ? new SceneIdentityMap(
        (groupedWaapi ?? groupSvgWaapiElements(host, snapshot.topology, elements)).occurrences.map(
          group => [group.identity, group.elements] as const,
        ),
      )
    : undefined;
  const animationElementsByPublicId = new Map<string, Set<Element>>();
  const firstElementByPublicId = new Map<string, Element>();

  for (const node of snapshot.topology) {
    const element = elements.get(node.identity);
    if (element === undefined) continue;

    const publicId = resolveEffectivePublicId(node);
    targets.set(
      element,
      Object.freeze({
        identity: node.identity,
        semanticOwner: node.semanticOwner,
        ...(publicId === undefined ? {} : { publicId }),
      }),
    );
    if (publicId !== undefined) {
      if (!firstElementByPublicId.has(publicId)) firstElementByPublicId.set(publicId, element);
      const owned = animationElementsByPublicId.get(publicId) ?? new Set<Element>();
      owned.add(element);

      if (animationElementsByIdentity !== undefined) {
        for (const descriptor of animationElementsByIdentity.get(node.identity) ?? []) owned.add(descriptor);
      }
      animationElementsByPublicId.set(publicId, owned);
    }
  }

  // 将动画外层包装 <g> 还原为内部带 data-retikz-id 的真实图元元素
  const resolvePublicIdElement = (element: Element, publicId: string): Element => {
    if (element.getAttribute('data-retikz-id') === publicId) return element;
    for (const candidate of element.querySelectorAll('[data-retikz-id]')) {
      if (candidate.getAttribute('data-retikz-id') === publicId) return candidate;
    }
    return element;
  };

  // 从事件 target 上溯到会话拓扑已索引的 occurrence 元素
  const locateElement = (event: Event): Element | null => {
    let element = isDomElement(event.target, host) ? event.target : null;

    while (element !== null) {
      if (targets.has(element)) return element;
      if (element === host) return null;
      element = element.parentElement;
    }

    return null;
  };

  const lastMatchedElementById = new Map<string, Element>();
  const stoppedByElement = new WeakMap<Element, Set<Animation>>();

  return Object.freeze({
    handlers,
    locate: event => {
      const element = locateElement(event);
      if (element === null) return null;
      const target = targets.get(element) ?? null;
      if (target?.publicId !== undefined) lastMatchedElementById.set(target.publicId, element);
      return target;
    },
    buildContext: createContextBuilder({
      renderer: 'svg',
      root: host,
      scene,
      resolvePrimitivePaths: id => primitivePathsByPublicId.get(id),
      resolveElement: (event, id) => {
        const hit = locateElement(event);
        if (hit !== null && targets.get(hit)?.publicId === id) return resolvePublicIdElement(hit, id);
        const fallback = lastMatchedElementById.get(id) ?? firstElementByPublicId.get(id);
        return fallback === undefined ? null : resolvePublicIdElement(fallback, id);
      },
      resolvePoint: createLayoutPointProjector(host, scene.layout),
      makeAnimation: id =>
        createSvgAnimationControls(host, id, stoppedByElement, publicId => [
          ...(animationElementsByPublicId.get(publicId) ?? []),
        ]),
    }),
  });
};
