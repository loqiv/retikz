import type { PropertyPath } from '@retikz/foundation';

import {
  createContextBuilder,
  createLayoutPointProjector,
  mergeAnimationEventHandlers,
  noopAnimationControls,
} from '../../../_hydration';
import type { HydrationHandlers, Locate } from '../../../_hydration';
import type { HitPoint } from '../../../canvas';
import { hitTest } from '../../../canvas-dom';
import { warnUnsupported } from '../../../canvas/paint';
import { createPublicIdPrimitivePathMap, createSemanticOwnerPublicIdMap, mergeRenderHandlers } from '../../_shared';
import type {
  InputRenderRuntimeConfig,
  RuntimeHydrationBinding,
  SceneIdentityMap,
  SceneRuntimeSnapshot,
} from '../../_shared';
import type { CanvasAnimationState } from '../animation';
import { CanvasSceneIndex } from '../state';

type InputCanvasHydrationBinding = {
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  config: Pick<InputRenderRuntimeConfig, 'handlerContributions' | 'animation' | 'onWarn'>;
  animation: CanvasAnimationState | undefined;
  previousHitCache: CanvasHitCache | undefined;
  canReuseHitCache?: boolean;
  reusableUserHandlers?: HydrationHandlers;
};

type InputConstructCanvasHydrationBinding = {
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  config: Pick<InputRenderRuntimeConfig, 'animation'>;
  animation: CanvasAnimationState | undefined;
  hitCache: CanvasHitCache;
  handlers: HydrationHandlers;
  userHandlers: HydrationHandlers;
};

type CreatedCanvasHydration = {
  binding: CanvasHydrationBinding | undefined;
  hitCache: CanvasHitCache | undefined;
};

/**
 * 与特定 `SceneRuntimeSnapshot` 绑定的惰性命中场景与拓扑索引缓存：
 * - 动画场景直接共享 `animation.sceneIndex`（零二次场景克隆）；
 * - 静态场景在首次命中测试时通过单趟 `CanvasSceneIndex.build` 惰性构建，纯回调更新直接复用
 */
export class CanvasHitCache {
  readonly snapshot: SceneRuntimeSnapshot;
  readonly projectPoint: (event: Event) => HitPoint | null;
  readonly sharedSceneIndex: CanvasSceneIndex | undefined;

  private publicIdByOwnerCache: SceneIdentityMap<string> | undefined;
  private primitivePathsByPublicIdCache: ReadonlyMap<string, ReadonlyArray<PropertyPath>> | undefined;
  private sceneIndexCache: CanvasSceneIndex | undefined;

  constructor(host: HTMLCanvasElement, snapshot: SceneRuntimeSnapshot, sharedSceneIndex?: CanvasSceneIndex) {
    this.snapshot = snapshot;
    this.projectPoint = createLayoutPointProjector(host, snapshot.scene.layout);
    this.sharedSceneIndex = sharedSceneIndex;
    this.sceneIndexCache = sharedSceneIndex;
    this.publicIdByOwnerCache = sharedSceneIndex?.publicIdByOwner;
  }

  /** 按需构建并缓存语义归属者到公开 ID 的映射 */
  getOrCreatePublicIdByOwner(): SceneIdentityMap<string> {
    return (this.publicIdByOwnerCache ??= createSemanticOwnerPublicIdMap(this.snapshot.topology));
  }

  /** 按需构建并缓存公开 ID 到图元属性路径列表的映射 */
  getOrCreatePrimitivePathsByPublicId(): ReadonlyMap<string, ReadonlyArray<PropertyPath>> {
    return (this.primitivePathsByPublicIdCache ??= createPublicIdPrimitivePathMap(
      this.snapshot.topology,
      this.getOrCreatePublicIdByOwner(),
    ));
  }

  /** 首次命中测试时返回共享或惰性单趟构建的 `CanvasSceneIndex` */
  getOrCreateSceneIndex(): CanvasSceneIndex {
    if (this.sceneIndexCache !== undefined) return this.sceneIndexCache;

    this.sceneIndexCache = CanvasSceneIndex.build({
      snapshot: this.snapshot,
      trackAnimations: false,
      publicIdByOwner: this.getOrCreatePublicIdByOwner(),
    });
    return this.sceneIndexCache;
  }
}

/** 封装单帧 Canvas 水合的目标定位、上下文解析、事件动画合并与惰性命中缓存生命周期 */
export class CanvasHydrationBinding implements RuntimeHydrationBinding {
  readonly handlers: HydrationHandlers;
  readonly userHandlers: HydrationHandlers;
  readonly locate: Locate;
  readonly buildContext: RuntimeHydrationBinding['buildContext'];
  readonly hitCache: CanvasHitCache;

  /** 构造与当前 snapshot、handlers、per-id animation 对应的水合绑定与可复用命中缓存 */
  static create(input: InputCanvasHydrationBinding): CreatedCanvasHydration {
    const { host, snapshot, config, animation, previousHitCache, canReuseHitCache = false } = input;
    const userHandlers = input.reusableUserHandlers ?? mergeRenderHandlers(config.handlerContributions);
    const sharedSceneIndex = animation?.sceneIndex;
    const eventEntries = sharedSceneIndex?.eventEntries;
    const hasEventAnimationTrack = eventEntries !== undefined && eventEntries.length > 0;
    const reusableHitCache =
      previousHitCache !== undefined &&
      previousHitCache.sharedSceneIndex === sharedSceneIndex &&
      (canReuseHitCache || previousHitCache.snapshot === snapshot)
        ? previousHitCache
        : undefined;

    if (!hasEventAnimationTrack && Object.keys(userHandlers).length === 0) {
      return { binding: undefined, hitCache: reusableHitCache };
    }

    // 仅在存在 onEvent 轨道时 O(K) 直接消费单趟收集的 eventEntries，零全拓扑扫描与 readPropertyPath
    const handlers =
      hasEventAnimationTrack && animation !== undefined
        ? mergeAnimationEventHandlers(
            userHandlers,
            visit => {
              for (const entry of eventEntries) visit(entry.hostId, entry.tracks);
            },
            {
              onTriggerEvent: (id, eventName) => animation.triggerPublicId(id, `event:${eventName}`),
              onUnsupportedEvent: (hostId, eventName) =>
                warnUnsupported(
                  config.onWarn,
                  'animation',
                  `Canvas animation: unsupported event trigger "${eventName}" on "${hostId}"; skipping.`,
                ),
            },
          )
        : userHandlers;

    if (Object.keys(handlers).length === 0) {
      return { binding: undefined, hitCache: reusableHitCache };
    }

    const hitCache = reusableHitCache ?? new CanvasHitCache(host, snapshot, sharedSceneIndex);
    const binding = new CanvasHydrationBinding({
      host,
      snapshot,
      config,
      animation,
      hitCache,
      handlers,
      userHandlers,
    });
    return { binding, hitCache };
  }

  private constructor(input: InputConstructCanvasHydrationBinding) {
    const { host, snapshot, config, animation, hitCache, handlers, userHandlers } = input;
    this.handlers = handlers;
    this.userHandlers = userHandlers;
    this.hitCache = hitCache;

    const staticHitTime = config.animation?.snapshotAt ?? (config.animation?.enabled === false ? undefined : 0);
    this.locate = event => {
      const point = hitCache.projectPoint(event);
      if (point === null) return null;

      const context2d = host.getContext('2d') ?? undefined;
      const animOptions =
        animation !== undefined
          ? animation.resolveHitTestOptions()
          : staticHitTime === undefined
            ? undefined
            : { time: staticHitTime };
      const sceneIndex = hitCache.getOrCreateSceneIndex();
      const token = hitTest(sceneIndex.scene, point, { context2d, ...animOptions });
      return token === null ? null : (sceneIndex.hitTargets.get(token) ?? null);
    };

    this.buildContext = createContextBuilder({
      renderer: 'canvas',
      root: host,
      scene: snapshot.scene,
      resolvePrimitivePaths: id => hitCache.getOrCreatePrimitivePathsByPublicId().get(id),
      resolveElement: () => null,
      resolvePoint: hitCache.projectPoint,
      makeAnimation: id => animation?.createHydrationControlsForPublicId(id) ?? noopAnimationControls,
    });
  }
}
