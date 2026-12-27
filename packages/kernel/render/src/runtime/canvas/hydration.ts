import type { Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath, readPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import {
  createContextBuilder,
  createLayoutPointProjector,
  mergeAnimationEventHandlers,
  noopAnimationControls,
} from '../../_hydration';
import type { HydrationTarget, Locate } from '../../_hydration';
import { prepareRuntimeSceneContent, prepareSceneContent } from '../../_shared';
import type { HitTestOptions } from '../../canvas';
import { hitTest } from '../../canvas-dom';
import { warnUnsupported } from '../../canvas/paint';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { createPublicIdPrimitivePathMap, createSemanticOwnerPublicIdMap, mergeRenderHandlers } from '../_shared';
import type { InputRenderRuntimeConfig, RuntimeHydrationBinding, SceneRuntimeSnapshot } from '../_shared';
import type { CanvasAnimationState } from './animation-index';

type CanvasHitState = Readonly<{
  hitScene: Scene;
  targets: ReadonlyMap<string, HydrationTarget>;
}>;

/** 与特定 `SceneRuntimeSnapshot` 绑定的惰性命中场景与拓扑索引缓存（纯回调更新时直接复用） */
export class CanvasHitCache {
  readonly snapshot: SceneRuntimeSnapshot;
  readonly projectPoint: ReturnType<typeof createLayoutPointProjector>;

  private publicIdByOwner: ReturnType<typeof createSemanticOwnerPublicIdMap> | undefined;
  private topologyByPath: ReadonlyMap<string, SceneRuntimeSnapshot['topology'][number]> | undefined;
  private primitivePathsByPublicId: ReturnType<typeof createPublicIdPrimitivePathMap> | undefined;
  private hitState: CanvasHitState | undefined;

  constructor(
    host: HTMLCanvasElement,
    snapshot: SceneRuntimeSnapshot,
    initialPublicIdByOwner?: ReturnType<typeof createSemanticOwnerPublicIdMap>,
    initialTopologyByPath?: ReadonlyMap<string, SceneRuntimeSnapshot['topology'][number]>,
  ) {
    this.snapshot = snapshot;
    this.projectPoint = createLayoutPointProjector(host, snapshot.scene.layout);
    this.publicIdByOwner = initialPublicIdByOwner;
    this.topologyByPath = initialTopologyByPath;
  }

  /** 按需构建并缓存语义归属者到公开 ID 的映射 */
  getPublicIdByOwner(): ReturnType<typeof createSemanticOwnerPublicIdMap> {
    return (this.publicIdByOwner ??= createSemanticOwnerPublicIdMap(this.snapshot.topology));
  }

  /** 按需构建并缓存公开 ID 到图元属性路径列表的映射 */
  getPrimitivePathsByPublicId(): ReturnType<typeof createPublicIdPrimitivePathMap> {
    return (this.primitivePathsByPublicId ??= createPublicIdPrimitivePathMap(
      this.snapshot.topology,
      this.getPublicIdByOwner(),
    ));
  }

  /** 首次命中测试时惰性构建并缓存令牌化命中场景与目标映射 */
  getHitState(): CanvasHitState {
    if (this.hitState !== undefined) return this.hitState;

    const topologyByPath = (this.topologyByPath ??= new Map(
      this.snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]),
    ));
    const publicIdByOwner = this.getPublicIdByOwner();
    const targets = new Map<string, HydrationTarget>();

    const stamp = (
      primitive: ScenePrimitive,
      path: PropertyPath,
      inheritedPublicId: string | undefined,
    ): ScenePrimitive => {
      const token = encodePropertyPath(path);
      const topology = topologyByPath.get(token);
      if (topology === undefined)
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas hydration topology is incomplete');

      const effectivePublicId = topology.publicId ?? publicIdByOwner.get(topology.semanticOwner) ?? inheritedPublicId;
      targets.set(token, {
        identity: topology.identity,
        semanticOwner: topology.semanticOwner,
        ...(effectivePublicId === undefined ? {} : { publicId: effectivePublicId }),
      });

      return {
        ...primitive,
        id: token,
        ...(primitive.type === 'group'
          ? {
              children: primitive.children.map((child, index) =>
                stamp(child, [...path, 'children', index], effectivePublicId),
              ),
            }
          : {}),
      };
    };

    const hitScene = prepareRuntimeSceneContent({
      ...this.snapshot.scene,
      primitives: this.snapshot.scene.primitives.map((primitive, index) =>
        stamp(primitive, ['primitives', index], undefined),
      ),
    });

    this.hitState = { hitScene, targets };
    return this.hitState;
  }
}

const createCanvasLocate =
  (
    host: HTMLCanvasElement,
    hitCache: CanvasHitCache,
    resolveAnimationHitOptions: () => Omit<HitTestOptions, 'context2d' | 'strokeTolerance'> | undefined,
  ): Locate =>
  event => {
    const point = hitCache.projectPoint(event);
    if (point === null) return null;

    const context = host.getContext('2d') ?? undefined;
    const animOptions = resolveAnimationHitOptions();
    const { hitScene, targets } = hitCache.getHitState();
    const token = hitTest(hitScene, point, { context2d: context, ...animOptions });
    return token === null ? null : (targets.get(token) ?? null);
  };

/** 构造 Canvas 水合绑定所需的输入配置 */
export type BuildCanvasHydrationBindingInput = Readonly<{
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  config: Pick<InputRenderRuntimeConfig, 'handlerContributions' | 'animation' | 'onWarn'>;
  animation: CanvasAnimationState | undefined;
  previousHitCache: CanvasHitCache | undefined;
  canReuseHitCache?: boolean;
}>;

/** 构造与当前 snapshot、handlers、per-id animation 对应的绑定描述；hitScene 与派生拓扑表均按需惰性构建 */
export const buildCanvasHydrationBinding = (
  input: BuildCanvasHydrationBindingInput,
): Readonly<{ binding: RuntimeHydrationBinding | undefined; hitCache: CanvasHitCache | undefined }> => {
  const { host, snapshot, config, animation, previousHitCache, canReuseHitCache = false } = input;
  const scene = snapshot.scene;
  const userHandlers = mergeRenderHandlers(config.handlerContributions);
  const tracksByPrimitive = animation === undefined ? undefined : prepareSceneContent(scene).primitiveTracksMap;
  const reusableHitCache =
    previousHitCache !== undefined && (canReuseHitCache || previousHitCache.snapshot === snapshot)
      ? previousHitCache
      : undefined;

  let hasEventAnimationTrack = false;
  if (tracksByPrimitive !== undefined && tracksByPrimitive.size > 0) {
    for (const tracks of tracksByPrimitive.values()) {
      if (tracks.some(track => typeof track.trigger === 'object')) {
        hasEventAnimationTrack = true;
        break;
      }
    }
  }
  if (!hasEventAnimationTrack && Object.keys(userHandlers).length === 0) {
    return { binding: undefined, hitCache: reusableHitCache };
  }

  let publicIdByOwner: ReturnType<typeof createSemanticOwnerPublicIdMap> | undefined;
  let topologyByPath: Map<string, SceneRuntimeSnapshot['topology'][number]> | undefined;

  // ⚡仅在存在 onEvent 动画轨道时才扫描拓扑合并事件触发器；纯 load / visible / manual 与无动画场景零拓扑扫描
  let handlers = userHandlers;
  if (hasEventAnimationTrack && tracksByPrimitive !== undefined) {
    publicIdByOwner = reusableHitCache?.getPublicIdByOwner() ?? createSemanticOwnerPublicIdMap(snapshot.topology);
    topologyByPath = new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
    const resolvedPublicIdByOwner = publicIdByOwner;
    const resolvedTopologyByPath = topologyByPath;
    handlers = mergeAnimationEventHandlers(
      userHandlers,
      visit => {
        for (const node of snapshot.topology) {
          const primitive = readPropertyPath(snapshot.scene, node.primitivePath) as ScenePrimitive | undefined;
          if (primitive === undefined) continue;
          const tracks = tracksByPrimitive.get(primitive);
          if (tracks === undefined) continue;
          let hostId = node.publicId ?? resolvedPublicIdByOwner.get(node.semanticOwner) ?? primitive.id;
          // 无有效 id 的子图元沿用最近的组宿主；资源中的局部 id 不覆盖使用处
          for (let length = node.primitivePath.length - 2; hostId === undefined && length > 0; length -= 2) {
            const path = node.primitivePath.slice(0, length);
            const parent = resolvedTopologyByPath.get(encodePropertyPath(path))!;
            hostId =
              parent.publicId ??
              resolvedPublicIdByOwner.get(parent.semanticOwner) ??
              (readPropertyPath(snapshot.scene, path) as ScenePrimitive | undefined)?.id;
          }
          visit(hostId, tracks);
        }
      },
      {
        onTriggerEvent: (id, eventName) => animation?.triggerPublicId(id, `event:${eventName}`),
        onUnsupportedEvent: (hostId, eventName) =>
          warnUnsupported(
            config.onWarn,
            'animation',
            `Canvas animation: unsupported event trigger "${eventName}" on "${hostId}"; skipping.`,
          ),
      },
    );
  }
  if (Object.keys(handlers).length === 0) {
    return { binding: undefined, hitCache: reusableHitCache };
  }

  const hitCache = reusableHitCache ?? new CanvasHitCache(host, snapshot, publicIdByOwner, topologyByPath);
  const staticHitTime = config.animation?.snapshotAt ?? (config.animation?.enabled === false ? undefined : 0);
  const locate = createCanvasLocate(host, hitCache, () =>
    animation !== undefined
      ? animation.resolveHitTestOptions()
      : staticHitTime === undefined
        ? undefined
        : { time: staticHitTime },
  );

  return {
    hitCache,
    binding: {
      handlers,
      locate,
      buildContext: createContextBuilder({
        renderer: 'canvas',
        root: host,
        scene,
        resolvePrimitivePaths: id => hitCache.getPrimitivePathsByPublicId().get(id),
        resolveElement: () => null,
        resolvePoint: hitCache.projectPoint,
        makeAnimation: id => animation?.createHydrationControlsForPublicId(id) ?? noopAnimationControls,
      }),
    },
  };
};
