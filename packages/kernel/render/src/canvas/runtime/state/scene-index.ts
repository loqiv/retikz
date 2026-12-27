import type { IRAnimationTrack, Scene, ScenePrimitive } from '@retikz/core';
import { transformsToMatrix } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { AffineMatrix, BoundsRect } from '@retikz/math';
import { AFFINE_IDENTITY, boundsToRect, multiplyAffine } from '@retikz/math';
import type { SceneIdentity, SceneOccurrence } from '@retikz/reconciler';

import { isAutoplayTrigger } from '../../../_animation';
import type { HydrationTarget } from '../../../_hydration';
import { createSemanticOwnerPublicIdMap, SceneIdentityMap } from '../../../_runtime';
import type { SceneRuntimeSnapshot } from '../../../_runtime';
import { accumulatePrimitiveGeometryBounds, prepareSceneContent, sharePreparedSceneResources } from '../../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../../error';

const EMPTY_ANIMATED_ENTRIES: ReadonlyArray<CanvasAnimatedEntry> = Object.freeze([]);
const EMPTY_VISIBLE_ENTRIES: ReadonlyArray<CanvasVisibleEntry> = Object.freeze([]);
const EMPTY_EVENT_ENTRIES: ReadonlyArray<CanvasEventEntry> = Object.freeze([]);
const EMPTY_TOKENS_BY_PUBLIC_ID: ReadonlyMap<string, ReadonlyArray<string>> = new Map();
const EMPTY_ANIMATED_BY_IDENTITY = new SceneIdentityMap<CanvasAnimatedEntry>();

type CanvasAnimatedEntry = Readonly<{
  identity: SceneIdentity;
  token: string;
  primitive: ScenePrimitive;
  tracks: ReadonlyArray<IRAnimationTrack>;
}>;

/** 含 `visible` 触发器图元的单趟收集记录，按需惰性缓存场景坐标系包围盒 */
export type CanvasVisibleEntry = Readonly<{
  token: string;
  getBounds: () => BoundsRect | undefined;
}>;

type CanvasEventEntry = Readonly<{
  hostId: string;
  tracks: ReadonlyArray<IRAnimationTrack>;
}>;

type InputBuildCanvasSceneIndex = {
  snapshot: SceneRuntimeSnapshot;
  previous?: CanvasSceneIndex;
  allocateToken?: () => string;
  trackAnimations: boolean;
  publicIdByOwner?: SceneIdentityMap<string>;
};

type StampContext = {
  inheritedPublicId: string | undefined;
  inheritedEventHostId: string | undefined;
  parentMatrix: AffineMatrix;
};

type AnimationCollector = {
  primitiveTracksMap: Map<ScenePrimitive, Array<IRAnimationTrack>>;
  tokensByPublicId: Map<string, Array<string>>;
  animatedEntries: Array<CanvasAnimatedEntry>;
  animatedEntryByIdentity: SceneIdentityMap<CanvasAnimatedEntry>;
  visibleEntries: Array<CanvasVisibleEntry>;
  eventEntries: Array<CanvasEventEntry>;
  hasAnyVisibleTrack: boolean;
  hasAutoplayTrigger: boolean;
};

type CanvasSceneIndexFields = {
  scene: Scene;
  tokenByIdentity: SceneIdentityMap<string>;
  liveTokens: ReadonlySet<string>;
  tokensByPublicId: ReadonlyMap<string, ReadonlyArray<string>>;
  hitTargets: ReadonlyMap<string, HydrationTarget>;
  publicIdByOwner: SceneIdentityMap<string>;
  animatedEntries: ReadonlyArray<CanvasAnimatedEntry>;
  animatedEntryByIdentity: SceneIdentityMap<CanvasAnimatedEntry>;
  visibleEntries: ReadonlyArray<CanvasVisibleEntry>;
  hasVisibleCamera: boolean;
  eventEntries: ReadonlyArray<CanvasEventEntry>;
  hasAutoplayTrigger: boolean;
};

/** 热路径手写循环比较属性路径，避免调用 `.every` 分配回调闭包 */
const isPathEqual = (left: PropertyPath, right: PropertyPath): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

/** 常规 DFS 先序拓扑下 O(1) 零分配游标命中，仅首次乱序时懒建 `encodePropertyPath` 查找表 */
const createTopologyLookup = (
  topology: ReadonlyArray<SceneOccurrence>,
): ((path: PropertyPath) => SceneOccurrence | undefined) => {
  let cursor = 0;
  let byPath: Map<string, SceneOccurrence> | undefined;

  return path => {
    if (byPath === undefined) {
      const candidate = topology.at(cursor);
      if (candidate !== undefined && isPathEqual(candidate.primitivePath, path)) {
        cursor += 1;
        return candidate;
      }
      byPath = new Map(topology.map(node => [encodePropertyPath(node.primitivePath), node]));
    }
    return byPath.get(encodePropertyPath(path));
  };
};

const createVisibleEntry = (
  token: string,
  primitive: ScenePrimitive,
  parentMatrix: AffineMatrix,
): CanvasVisibleEntry => {
  let cached: BoundsRect | null | undefined;
  return {
    token,
    getBounds: () => {
      if (cached === undefined) {
        const bbox = accumulatePrimitiveGeometryBounds(primitive, parentMatrix, undefined);
        cached = bbox === undefined ? null : boundsToRect(bbox);
      }
      return cached ?? undefined;
    },
  };
};

const createAnimationCollector = (scene: Scene): AnimationCollector => {
  const prepared = prepareSceneContent(scene);
  let hasAnyVisibleTrack = false;
  for (const occurrence of prepared.animationOccurrences) {
    if (occurrence.primitive.animations?.some(track => track.trigger === 'visible')) {
      hasAnyVisibleTrack = true;
      break;
    }
  }
  return {
    primitiveTracksMap: prepared.primitiveTracksMap,
    tokensByPublicId: new Map(),
    animatedEntries: [],
    animatedEntryByIdentity: new SceneIdentityMap(),
    visibleEntries: [],
    eventEntries: [],
    hasAnyVisibleTrack,
    hasAutoplayTrigger: scene.animations.some(isAutoplayTrigger),
  };
};

/**
 * Canvas 单趟构建的统一场景保留态索引：
 * 一次 DFS 同步产出令牌化 `Scene`、命中目标表 `hitTargets`，以及动画场景下的
 * `animatedEntries` / `visibleEntries` / `eventEntries` / `tokensByPublicId`，
 * 彻底消除动画与命中测试对整棵 `Scene` 的二次克隆与重复 `readPropertyPath` 遍历
 */
export class CanvasSceneIndex {
  readonly scene: Scene;
  readonly tokenByIdentity: SceneIdentityMap<string>;
  readonly liveTokens: ReadonlySet<string>;
  readonly tokensByPublicId: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly hitTargets: ReadonlyMap<string, HydrationTarget>;
  readonly publicIdByOwner: SceneIdentityMap<string>;
  readonly animatedEntries: ReadonlyArray<CanvasAnimatedEntry>;
  readonly animatedEntryByIdentity: SceneIdentityMap<CanvasAnimatedEntry>;
  readonly visibleEntries: ReadonlyArray<CanvasVisibleEntry>;
  readonly hasVisibleCamera: boolean;
  readonly eventEntries: ReadonlyArray<CanvasEventEntry>;
  readonly hasAutoplayTrigger: boolean;

  /** 单趟遍历 `snapshot.scene` 与 `snapshot.topology` 构建本帧统一场景索引 */
  static build(input: InputBuildCanvasSceneIndex): CanvasSceneIndex {
    const { snapshot, previous, trackAnimations } = input;
    let fallbackSequence = 0;
    const allocateToken = input.allocateToken ?? (() => `h${fallbackSequence++}`);
    const publicIdByOwner = input.publicIdByOwner ?? createSemanticOwnerPublicIdMap(snapshot.topology);
    const lookupTopology = createTopologyLookup(snapshot.topology);
    const collector = trackAnimations ? createAnimationCollector(snapshot.scene) : undefined;

    const tokenByIdentity = new SceneIdentityMap<string>();
    const liveTokens = new Set<string>();
    const hitTargets = new Map<string, HydrationTarget>();
    const hasVisibleCamera =
      trackAnimations &&
      snapshot.scene.animations.some(track => track.property === 'viewBox' && track.trigger === 'visible');
    let visitedCount = 0;
    const pathStack: Array<string | number> = [];

    const stampList = (
      primitives: ReadonlyArray<ScenePrimitive>,
      segment: 'primitives' | 'children',
      context: StampContext,
    ): Array<ScenePrimitive> => {
      const stamped = new Array<ScenePrimitive>(primitives.length);
      for (let index = 0; index < primitives.length; index += 1) {
        const primitive = primitives[index];
        pathStack.push(segment, index);
        const topology = lookupTopology(pathStack);
        if (topology === undefined) {
          pathStack.length -= 2;
          throw new RetikzRenderError(
            RetikzRenderErrorCode.Runtime,
            trackAnimations ? 'Canvas animation topology is incomplete' : 'Canvas hydration topology is incomplete',
          );
        }

        const token = previous?.tokenByIdentity.get(topology.identity) ?? allocateToken();
        if (!tokenByIdentity.set(topology.identity, token)) {
          pathStack.length -= 2;
          throw new RetikzRenderError(
            RetikzRenderErrorCode.Runtime,
            'Canvas animation topology has duplicate identity',
          );
        }
        visitedCount += 1;
        liveTokens.add(token);

        const ownerPublicId = topology.publicId ?? publicIdByOwner.get(topology.semanticOwner);
        const effectivePublicId = ownerPublicId ?? context.inheritedPublicId;
        const eventHostId = ownerPublicId ?? primitive.id ?? context.inheritedEventHostId;

        hitTargets.set(
          token,
          Object.freeze({
            identity: topology.identity,
            semanticOwner: topology.semanticOwner,
            ...(effectivePublicId === undefined ? {} : { publicId: effectivePublicId }),
          }),
        );

        if (collector !== undefined) {
          if (effectivePublicId !== undefined) {
            const list = collector.tokensByPublicId.get(effectivePublicId);
            if (list === undefined) collector.tokensByPublicId.set(effectivePublicId, [token]);
            else list.push(token);
          }

          const tracks = collector.primitiveTracksMap.get(primitive);
          if (tracks !== undefined && tracks.length > 0) {
            const entry: CanvasAnimatedEntry = {
              identity: topology.identity,
              token,
              primitive,
              tracks,
            };
            collector.animatedEntries.push(entry);
            collector.animatedEntryByIdentity.set(topology.identity, entry);

            let hasVisible = false;
            let hasEvent = false;
            for (const track of tracks) {
              if (!collector.hasAutoplayTrigger && isAutoplayTrigger(track)) collector.hasAutoplayTrigger = true;
              if (track.trigger === 'visible') hasVisible = true;
              else if (typeof track.trigger === 'object') hasEvent = true;
            }

            if (hasVisible) {
              collector.visibleEntries.push(createVisibleEntry(token, primitive, context.parentMatrix));
            }
            if (hasEvent && eventHostId !== undefined) {
              collector.eventEntries.push({ hostId: eventHostId, tracks });
            }
          }
        }

        if (primitive.type === 'group') {
          const childMatrix =
            collector?.hasAnyVisibleTrack && primitive.transforms !== undefined && primitive.transforms.length > 0
              ? multiplyAffine(context.parentMatrix, transformsToMatrix(primitive.transforms))
              : context.parentMatrix;
          stamped[index] = {
            ...primitive,
            id: token,
            children: stampList(primitive.children, 'children', {
              inheritedPublicId: effectivePublicId,
              inheritedEventHostId: eventHostId,
              parentMatrix: childMatrix,
            }),
          };
        } else {
          stamped[index] = { ...primitive, id: token };
        }
        pathStack.length -= 2;
      }
      return stamped;
    };

    const stampedPrimitives = stampList(snapshot.scene.primitives, 'primitives', {
      inheritedPublicId: undefined,
      inheritedEventHostId: undefined,
      parentMatrix: AFFINE_IDENTITY,
    });

    // 若调用方传入了多余的未访问拓扑项，校验其不含重复身份以保持既有错误契约
    if (visitedCount !== snapshot.topology.length) {
      const seenIdentities = new SceneIdentityMap<boolean>();
      for (const node of snapshot.topology) {
        if (!seenIdentities.set(node.identity, true)) {
          throw new RetikzRenderError(
            RetikzRenderErrorCode.Runtime,
            'Canvas animation topology has duplicate identity',
          );
        }
      }
    }

    // 令牌化副本仅替换图元 id，直接共享源场景已校验的 resourceMap，避免再跑慢路径 visitSceneContent
    const scene = sharePreparedSceneResources(snapshot.scene, {
      ...snapshot.scene,
      primitives: stampedPrimitives,
    });

    return new CanvasSceneIndex({
      scene,
      tokenByIdentity,
      liveTokens,
      tokensByPublicId: collector?.tokensByPublicId ?? EMPTY_TOKENS_BY_PUBLIC_ID,
      hitTargets,
      publicIdByOwner,
      animatedEntries: collector?.animatedEntries ?? EMPTY_ANIMATED_ENTRIES,
      animatedEntryByIdentity: collector?.animatedEntryByIdentity ?? EMPTY_ANIMATED_BY_IDENTITY,
      visibleEntries: collector?.visibleEntries ?? EMPTY_VISIBLE_ENTRIES,
      hasVisibleCamera,
      eventEntries: collector?.eventEntries ?? EMPTY_EVENT_ENTRIES,
      hasAutoplayTrigger: collector?.hasAutoplayTrigger ?? false,
    });
  }

  private constructor(fields: CanvasSceneIndexFields) {
    this.scene = fields.scene;
    this.tokenByIdentity = fields.tokenByIdentity;
    this.liveTokens = fields.liveTokens;
    this.tokensByPublicId = fields.tokensByPublicId;
    this.hitTargets = fields.hitTargets;
    this.publicIdByOwner = fields.publicIdByOwner;
    this.animatedEntries = fields.animatedEntries;
    this.animatedEntryByIdentity = fields.animatedEntryByIdentity;
    this.visibleEntries = fields.visibleEntries;
    this.hasVisibleCamera = fields.hasVisibleCamera;
    this.eventEntries = fields.eventEntries;
    this.hasAutoplayTrigger = fields.hasAutoplayTrigger;
  }
}
