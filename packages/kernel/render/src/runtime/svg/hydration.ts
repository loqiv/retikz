import { encodePropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import { createContextBuilder, createLayoutPointProjector } from '../../_hydration';
import type { HydrationAnimationControls, HydrationHandlers, HydrationTarget } from '../../_hydration';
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
import type { SvgIdIndex } from './id-index';
import type { SvgTargetIndex } from './target-index';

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

/** SVG per-id 动画控制：查公共 `data-retikz-id` 索引与 `[data-retikz-animation-owner]` 全部命中元素的 `getAnimations()` */
const createSvgAnimationControls = (
  root: Element,
  idIndex: SvgIdIndex,
  defaultId: string,
  stoppedByElement: WeakMap<Element, Set<Animation>>,
  resolveAdditionalElements?: (id: string) => ReadonlyArray<Element>,
): HydrationAnimationControls => {
  const animationsFor = (id: string, includeStopped: boolean): Array<readonly [Element, Animation]> => {
    const escaped = escapeCssAttributeValue(id);
    const elements = new Set<Element>(idIndex.getAll(id));
    for (const owner of root.querySelectorAll(`[data-retikz-animation-owner="${escaped}"]`)) {
      elements.add(owner);
    }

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

/** 构造 SVG 水合绑定所需的输入配置 */
export type SvgHydrationBindingInput = Readonly<{
  host: SVGSVGElement;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  elements: SceneIdentityMap<SVGElement>;
  idIndex: SvgIdIndex;
  targetIndex: SvgTargetIndex;
  hasAnimations: boolean;
  groupedWaapi?: GroupedSvgWaapiElements;
  reusableHandlers?: HydrationHandlers;
}>;

/** 封装单帧 SVG 水合的目标定位、上下文解析与按需懒建派生映射状态 */
export class SvgHydrationBinding implements RuntimeHydrationBinding {
  readonly handlers: HydrationHandlers;
  readonly locate: RuntimeHydrationBinding['locate'];
  readonly buildContext: RuntimeHydrationBinding['buildContext'];

  private readonly host: SVGSVGElement;
  private readonly snapshot: SceneRuntimeSnapshot;
  private readonly elements: SceneIdentityMap<SVGElement>;
  private readonly idIndex: SvgIdIndex;
  private readonly targetIndex: SvgTargetIndex;
  private readonly hasAnimations: boolean;
  private readonly groupedWaapi: GroupedSvgWaapiElements | undefined;

  private readonly resolvedTargets = new WeakMap<Element, HydrationTarget>();
  private readonly lastMatchedElementById = new Map<string, Element>();
  private readonly stoppedByElement = new WeakMap<Element, Set<Animation>>();
  private publicIdByOwnerCache: SceneIdentityMap<string> | undefined;
  private primitivePathsByPublicIdCache: ReadonlyMap<string, ReadonlyArray<PropertyPath>> | undefined;
  private firstElementByPublicIdCache: Map<string, Element> | undefined;
  private animationElementsByPublicIdCache: Map<string, Set<Element>> | undefined;

  /** 构造与当前 SVG DOM、handlers 和动画控制器对应的绑定实例；无回调时返回 `undefined` */
  static create(input: SvgHydrationBindingInput): SvgHydrationBinding | undefined {
    const handlers = input.reusableHandlers ?? mergeRenderHandlers(input.config.handlerContributions);
    if (Object.keys(handlers).length === 0) return undefined;

    return new SvgHydrationBinding(input, handlers);
  }

  private constructor(input: SvgHydrationBindingInput, handlers: HydrationHandlers) {
    this.handlers = handlers;
    this.host = input.host;
    this.snapshot = input.snapshot;
    this.elements = input.elements;
    this.idIndex = input.idIndex;
    this.targetIndex = input.targetIndex;
    this.hasAnimations = input.hasAnimations;
    this.groupedWaapi = input.groupedWaapi;

    const scene = this.snapshot.scene;
    this.locate = event => this.locateTarget(event);
    this.buildContext = createContextBuilder({
      renderer: 'svg',
      root: this.host,
      scene,
      resolvePrimitivePaths: id => this.getPrimitivePathsByPublicId().get(id),
      resolveElement: (event, id) => this.resolveElement(event, id),
      resolvePoint: createLayoutPointProjector(this.host, scene.layout),
      makeAnimation: id =>
        createSvgAnimationControls(this.host, this.idIndex, id, this.stoppedByElement, publicId => {
          this.ensurePublicIdDerivedMaps();
          return [...(this.animationElementsByPublicIdCache?.get(publicId) ?? [])];
        }),
    });
  }

  private locateTarget(event: Event): HydrationTarget | null {
    const element = this.locateElement(event);
    if (element === null) return null;
    const target = this.resolveTarget(element);
    if (target?.publicId !== undefined) this.lastMatchedElementById.set(target.publicId, element);
    return target;
  }

  // 从事件 target 上溯到会话拓扑已增量索引的 occurrence 元素
  private locateElement(event: Event): Element | null {
    let element = isDomElement(event.target, this.host) ? event.target : null;

    while (element !== null) {
      if (this.targetIndex.has(element)) return element;
      if (element === this.host) return null;
      element = element.parentElement;
    }

    return null;
  }

  // 基于当前 DOM 父链与增量元数据按需解析目标；自有 id 的图元 O(1) 返回，匿名图元再回退 semanticOwner 与祖先继承
  private resolveTarget(element: Element): HydrationTarget | null {
    const meta = this.targetIndex.get(element);
    if (meta === undefined) return null;
    if (meta.publicId !== undefined) return meta;

    const cached = this.resolvedTargets.get(element);
    if (cached !== undefined) return cached;

    const publicIdByOwner = this.getPublicIdByOwner();
    let publicId = publicIdByOwner.get(meta.semanticOwner);

    let cursor: Element | null = element.parentElement;
    while (publicId === undefined && cursor !== null && cursor !== this.host) {
      const ancestor = this.targetIndex.get(cursor);
      if (ancestor !== undefined) {
        publicId = ancestor.publicId ?? publicIdByOwner.get(ancestor.semanticOwner);
      }
      cursor = cursor.parentElement;
    }

    const target: HydrationTarget =
      publicId === undefined
        ? meta
        : Object.freeze({
            identity: meta.identity,
            semanticOwner: meta.semanticOwner,
            publicId,
          });
    this.resolvedTargets.set(element, target);
    return target;
  }

  private resolveElement(event: Event, id: string): Element | null {
    const hit = this.locateElement(event);
    if (hit !== null && this.resolveTarget(hit)?.publicId === id) return this.resolvePublicIdElement(hit, id);
    const direct = this.lastMatchedElementById.get(id) ?? this.idIndex.getAll(id).at(0);
    if (direct !== undefined) return this.resolvePublicIdElement(direct, id);
    this.ensurePublicIdDerivedMaps();
    const fallback = this.firstElementByPublicIdCache?.get(id);
    return fallback === undefined ? null : this.resolvePublicIdElement(fallback, id);
  }

  // 将动画外层包装 <g> 还原为内部带 data-retikz-id 的真实图元元素（通过公共索引沿父链 O(树深度) 判定）
  private resolvePublicIdElement(element: Element, publicId: string): Element {
    return this.idIndex.resolveInScope(element, publicId) ?? element;
  }

  private getPublicIdByOwner(): SceneIdentityMap<string> {
    return (this.publicIdByOwnerCache ??= createSemanticOwnerPublicIdMap(this.snapshot.topology));
  }

  private getPrimitivePathsByPublicId(): ReadonlyMap<string, ReadonlyArray<PropertyPath>> {
    return (this.primitivePathsByPublicIdCache ??= createPublicIdPrimitivePathMap(
      this.snapshot.topology,
      this.getPublicIdByOwner(),
    ));
  }

  private ensurePublicIdDerivedMaps(): void {
    if (this.firstElementByPublicIdCache !== undefined) return;

    const firstByPublicId = new Map<string, Element>();
    const animByPublicId = new Map<string, Set<Element>>();
    const publicIdByOwner = this.getPublicIdByOwner();
    const topologyByPath = new Map(this.snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
    const resolveEffectiveFromTopology = (node: (typeof this.snapshot.topology)[number]): string | undefined => {
      let publicId = node.publicId ?? publicIdByOwner.get(node.semanticOwner);
      for (let length = node.primitivePath.length - 2; publicId === undefined && length > 0; length -= 2) {
        const parent = topologyByPath.get(encodePropertyPath(node.primitivePath.slice(0, length)));
        if (parent !== undefined) publicId = parent.publicId ?? publicIdByOwner.get(parent.semanticOwner);
      }
      return publicId;
    };
    const animationElementsByIdentity = this.hasAnimations
      ? new SceneIdentityMap(
          (
            this.groupedWaapi ?? groupSvgWaapiElements(this.host, this.snapshot.topology, this.elements)
          ).occurrences.map(group => [group.identity, group.elements] as const),
        )
      : undefined;

    for (const node of this.snapshot.topology) {
      const element = this.elements.get(node.identity);
      if (element === undefined) continue;

      const publicId = resolveEffectiveFromTopology(node);
      if (publicId === undefined) continue;

      if (!firstByPublicId.has(publicId)) firstByPublicId.set(publicId, element);
      const owned = animByPublicId.get(publicId) ?? new Set<Element>();
      owned.add(element);
      if (animationElementsByIdentity !== undefined) {
        for (const descriptor of animationElementsByIdentity.get(node.identity) ?? []) owned.add(descriptor);
      }
      animByPublicId.set(publicId, owned);
    }

    this.firstElementByPublicIdCache = firstByPublicId;
    this.animationElementsByPublicIdCache = animByPublicId;
  }
}
