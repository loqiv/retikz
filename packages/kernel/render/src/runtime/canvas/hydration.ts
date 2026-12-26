import type { ScenePrimitive } from '@retikz/core';
import { encodePropertyPath, readPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import {
  HydrationController,
  createContextBuilder,
  createLayoutPointProjector,
  mergeAnimationEventHandlers,
  noopAnimationControls,
} from '../../_hydration';
import type { HydrationContextBuilder, HydrationHandlers, HydrationTarget, Locate } from '../../_hydration';
import { prepareRuntimeSceneContent, prepareSceneContent } from '../../_shared';
import { hitTest } from '../../canvas-dom';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import { createPublicIdPrimitivePathMap, createSemanticOwnerPublicIdMap, mergeRenderHandlers } from '../_shared';
import type { InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../_shared';
import type { CanvasAnimationState } from './animation-index';

/** Canvas 帧对应的纯水合绑定描述（不含 DOM 监听生命周期） */
export type CanvasHydrationBinding = Readonly<{
  handlers: HydrationHandlers;
  locate: Locate;
  buildContext: HydrationContextBuilder;
}>;

/** 与特定 `SceneRuntimeSnapshot` 绑定的命中场景与拓扑索引缓存（纯回调更新时直接复用） */
export type CanvasHitCache = Readonly<{
  snapshot: SceneRuntimeSnapshot;
  projectPoint: ReturnType<typeof createLayoutPointProjector>;
  locate: Locate;
  publicIdByOwner: ReturnType<typeof createSemanticOwnerPublicIdMap>;
  primitivePathsByPublicId: ReturnType<typeof createPublicIdPrimitivePathMap>;
}>;

const buildCanvasHitCache = (host: HTMLCanvasElement, snapshot: SceneRuntimeSnapshot): CanvasHitCache => {
  const scene = snapshot.scene;
  const topologyByPath = new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  const publicIdByOwner = createSemanticOwnerPublicIdMap(snapshot.topology);
  const primitivePathsByPublicId = createPublicIdPrimitivePathMap(snapshot.topology, publicIdByOwner);
  const targets = new Map<string, HydrationTarget>();

  const stamp = (primitive: ScenePrimitive, path: PropertyPath): ScenePrimitive => {
    const token = encodePropertyPath(path);
    const topology = topologyByPath.get(token);
    if (topology === undefined)
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas hydration topology is incomplete');

    targets.set(
      token,
      Object.freeze({
        identity: topology.identity,
        semanticOwner: topology.semanticOwner,
        ...(topology.publicId === undefined && publicIdByOwner.get(topology.semanticOwner) === undefined
          ? {}
          : { publicId: topology.publicId ?? publicIdByOwner.get(topology.semanticOwner) }),
      }),
    );

    return {
      ...primitive,
      id: token,
      ...(primitive.type === 'group'
        ? { children: primitive.children.map((child, index) => stamp(child, [...path, 'children', index])) }
        : {}),
    };
  };

  const hitScene = prepareRuntimeSceneContent({
    ...scene,
    primitives: snapshot.scene.primitives.map((primitive, index) => stamp(primitive, ['primitives', index])),
  });

  const projectPoint = createLayoutPointProjector(host, scene.layout);

  const locate: Locate = event => {
    const point = projectPoint(event);
    const context = host.getContext('2d') ?? undefined;
    context?.setTransform(1, 0, 0, 1, 0, 0);
    if (point === null) return null;

    const token = hitTest(hitScene, point, { context2d: context });
    return token === null ? null : (targets.get(token) ?? null);
  };

  return Object.freeze({ snapshot, projectPoint, locate, publicIdByOwner, primitivePathsByPublicId });
};

/** 构造与当前 snapshot、handlers、per-id animation 对应的绑定描述，同 snapshot 复用 hitCache */
export const buildCanvasHydrationBinding = (
  host: HTMLCanvasElement,
  snapshot: SceneRuntimeSnapshot,
  handlerContributions: InputRenderRuntimeConfig['handlerContributions'],
  animation: CanvasAnimationState | undefined,
  previousHitCache: CanvasHitCache | undefined,
): Readonly<{ binding: CanvasHydrationBinding | undefined; hitCache: CanvasHitCache | undefined }> => {
  const scene = snapshot.scene;
  const userHandlers = mergeRenderHandlers(handlerContributions);
  const tracksByPrimitive = animation === undefined ? undefined : prepareSceneContent(scene).primitiveTracksMap;
  if ((tracksByPrimitive === undefined || tracksByPrimitive.size === 0) && Object.keys(userHandlers).length === 0) {
    return Object.freeze({
      binding: undefined,
      hitCache: previousHitCache?.snapshot === snapshot ? previousHitCache : undefined,
    });
  }

  const reusableHitCache = previousHitCache?.snapshot === snapshot ? previousHitCache : undefined;
  const publicIdByOwner = reusableHitCache?.publicIdByOwner ?? createSemanticOwnerPublicIdMap(snapshot.topology);
  const topologyByPath =
    tracksByPrimitive === undefined || tracksByPrimitive.size === 0
      ? undefined
      : new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));

  // ⚡复用 Scene 的轨道索引，不为事件收集复制图元或改写 id
  const handlers =
    tracksByPrimitive === undefined || tracksByPrimitive.size === 0 || topologyByPath === undefined
      ? userHandlers
      : mergeAnimationEventHandlers(userHandlers, visit => {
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
        });
  if (Object.keys(handlers).length === 0) {
    return Object.freeze({ binding: undefined, hitCache: reusableHitCache });
  }

  const hitCache = reusableHitCache ?? buildCanvasHitCache(host, snapshot);

  return Object.freeze({
    hitCache,
    binding: Object.freeze({
      handlers,
      locate: hitCache.locate,
      buildContext: createContextBuilder({
        renderer: 'canvas',
        root: host,
        scene,
        resolvePrimitivePaths: id => hitCache.primitivePathsByPublicId.get(id),
        resolveElement: () => null,
        resolvePoint: hitCache.projectPoint,
        makeAnimation: id => animation?.createHydrationControlsForPublicId(id) ?? noopAnimationControls,
      }),
    }),
  });
};

/** 首次存在回调时创建控制器，已有控制器时原地增量更新（空绑定清掉全部监听） */
export const applyCanvasHydration = (
  existing: HydrationController | undefined,
  host: HTMLCanvasElement,
  binding: CanvasHydrationBinding | undefined,
): HydrationController | undefined => {
  if (existing !== undefined) {
    existing.update(binding ?? { handlers: {} });
    return existing;
  }

  if (binding === undefined) return undefined;
  return new HydrationController(host, binding.handlers, binding.locate, binding.buildContext, 'canvas');
};
