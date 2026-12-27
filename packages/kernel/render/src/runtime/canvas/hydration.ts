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

/** 与特定 `SceneRuntimeSnapshot` 绑定的命中场景与拓扑索引缓存（纯回调更新时直接复用） */
export type CanvasHitCache = Readonly<{
  snapshot: SceneRuntimeSnapshot;
  hitScene: Scene;
  targets: ReadonlyMap<string, HydrationTarget>;
  projectPoint: ReturnType<typeof createLayoutPointProjector>;
  publicIdByOwner: ReturnType<typeof createSemanticOwnerPublicIdMap>;
  primitivePathsByPublicId: ReturnType<typeof createPublicIdPrimitivePathMap>;
}>;

const buildCanvasHitCache = (
  host: HTMLCanvasElement,
  snapshot: SceneRuntimeSnapshot,
  sharedPublicIdByOwner?: ReturnType<typeof createSemanticOwnerPublicIdMap>,
  sharedTopologyByPath?: ReadonlyMap<string, SceneRuntimeSnapshot['topology'][number]>,
): CanvasHitCache => {
  const scene = snapshot.scene;
  const topologyByPath =
    sharedTopologyByPath ?? new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  const publicIdByOwner = sharedPublicIdByOwner ?? createSemanticOwnerPublicIdMap(snapshot.topology);
  const primitivePathsByPublicId = createPublicIdPrimitivePathMap(snapshot.topology, publicIdByOwner);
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
    ...scene,
    primitives: snapshot.scene.primitives.map((primitive, index) => stamp(primitive, ['primitives', index], undefined)),
  });

  const projectPoint = createLayoutPointProjector(host, scene.layout);

  return { snapshot, hitScene, targets, projectPoint, publicIdByOwner, primitivePathsByPublicId };
};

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
    const token = hitTest(hitCache.hitScene, point, { context2d: context, ...animOptions });
    return token === null ? null : (hitCache.targets.get(token) ?? null);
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

/** 构造与当前 snapshot、handlers、per-id animation 对应的绑定描述，空补丁场景未变时直接复用 hitCache */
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
  if ((tracksByPrimitive === undefined || tracksByPrimitive.size === 0) && Object.keys(userHandlers).length === 0) {
    return { binding: undefined, hitCache: reusableHitCache };
  }

  const publicIdByOwner = reusableHitCache?.publicIdByOwner ?? createSemanticOwnerPublicIdMap(snapshot.topology);
  const topologyByPath =
    tracksByPrimitive === undefined || tracksByPrimitive.size === 0
      ? undefined
      : new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));

  // ⚡复用 Scene 的轨道索引，不为事件收集复制图元或改写 id
  const handlers =
    tracksByPrimitive === undefined || tracksByPrimitive.size === 0 || topologyByPath === undefined
      ? userHandlers
      : mergeAnimationEventHandlers(
          userHandlers,
          visit => {
            for (const node of snapshot.topology) {
              const primitive = readPropertyPath(snapshot.scene, node.primitivePath) as ScenePrimitive | undefined;
              if (primitive === undefined) continue;
              const tracks = tracksByPrimitive.get(primitive);
              if (tracks === undefined) continue;
              let hostId = node.publicId ?? publicIdByOwner.get(node.semanticOwner) ?? primitive.id;
              // 无有效 id 的子图元沿用最近的组宿主；资源中的局部 id 不覆盖使用处
              for (let length = node.primitivePath.length - 2; hostId === undefined && length > 0; length -= 2) {
                const path = node.primitivePath.slice(0, length);
                const parent = topologyByPath.get(encodePropertyPath(path))!;
                hostId =
                  parent.publicId ??
                  publicIdByOwner.get(parent.semanticOwner) ??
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
  if (Object.keys(handlers).length === 0) {
    return { binding: undefined, hitCache: reusableHitCache };
  }

  const hitCache = reusableHitCache ?? buildCanvasHitCache(host, snapshot, publicIdByOwner, topologyByPath);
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
        resolvePrimitivePaths: id => hitCache.primitivePathsByPublicId.get(id),
        resolveElement: () => null,
        resolvePoint: hitCache.projectPoint,
        makeAnimation: id => animation?.createHydrationControlsForPublicId(id) ?? noopAnimationControls,
      }),
    },
  };
};
