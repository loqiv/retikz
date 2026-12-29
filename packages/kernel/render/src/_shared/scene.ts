import type {
  CanonicalAnimationTrack,
  Scene,
  SceneContentVisitContext,
  ScenePrimitive,
  SceneResource,
} from '@retikz/core';
import { visitSceneContent } from '@retikz/core';

import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import { isPaintResourceRef } from './paint';

/** 内部 Runtime 持有的稳定场景内容，生命周期内不允许修改 */
type PreparedSceneContent = {
  /** 按资源 id 查询当前快照资源 */
  resourceMap: ReadonlyMap<string, SceneResource>;
  /** 含动画的图元使用处列表，共享资源按宿主分别保存 */
  animationOccurrences: Array<{ primitive: ScenePrimitive; context: SceneContentVisitContext }>;
  /** 按主树图元归集自身及所用资源的动画轨道，共享资源按使用处登记 */
  primitiveTracksMap: Map<ScenePrimitive, Array<CanonicalAnimationTrack>>;
};

/** 仅保存显式接收的 Runtime 快照或私有副本；普通可变 Scene 不进入此缓存 */
const runtimeContentCache = new WeakMap<Scene, PreparedSceneContent>();
/** 仅共享已校验资源索引的衍生副本（如令牌化 Scene），避免重跑慢路径 `visitSceneContent` */
const sharedResourceMapCache = new WeakMap<Scene, ReadonlyMap<string, SceneResource>>();

/** 取得 Core 遍历时建立的资源索引，将内容错误归属到渲染器 */
const readSceneResources = (
  scene: Scene,
  visit?: (primitive: ScenePrimitive, context: SceneContentVisitContext) => void,
): ReadonlyMap<string, SceneResource> => {
  try {
    return visitSceneContent(scene, visit);
  } catch (cause) {
    if (isRetikzRenderError(cause)) throw cause;
    throw new RetikzRenderError(
      RetikzRenderErrorCode.SceneTopologyInvalid,
      `Invalid Scene resource content: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
  }
};

/** ⚡仅对稳定 Scene 建索引，在资源遍历中同时记录动画使用处与所属图元 */
export const prepareSceneContent = (scene: Scene): PreparedSceneContent => {
  const cached = runtimeContentCache.get(scene);
  if (cached !== undefined) return cached;
  const animationOccurrences: PreparedSceneContent['animationOccurrences'] = [];
  const primitiveTracksMap: PreparedSceneContent['primitiveTracksMap'] = new Map();
  let owner: ScenePrimitive;
  const resourceMap = readSceneResources(scene, (primitive, context) => {
    // Core 先访问普通图元，再访问该图元使用的 marker / pattern 内容
    if (!context.isResourceContent) owner = primitive;
    if (primitive.animations === undefined) return;
    animationOccurrences.push({ primitive, context });
    if (primitive.animations.length === 0) return;
    const tracks = primitiveTracksMap.get(owner);
    if (tracks === undefined) primitiveTracksMap.set(owner, [...primitive.animations]);
    else tracks.push(...primitive.animations);
  });
  const content: PreparedSceneContent = {
    resourceMap,
    animationOccurrences,
    primitiveTracksMap,
  };
  runtimeContentCache.set(scene, content);
  return content;
};

/** 准备 Runtime 借用的稳定场景或私有副本 */
export const prepareRuntimeSceneContent = (scene: Scene): Scene => {
  prepareSceneContent(scene);
  return scene;
};

/** 访问动画使用处，Runtime 内容复用已校验的归属，直接 Scene 保持实时读取 */
export const visitSceneAnimations = (
  scene: Scene,
  visit: (primitive: ScenePrimitive, context: SceneContentVisitContext) => void,
): void => {
  const content = runtimeContentCache.get(scene);
  if (content === undefined) {
    readSceneResources(scene, (primitive, context) => {
      if (primitive.animations !== undefined) visit(primitive, context);
    });
    return;
  }
  for (const entry of content.animationOccurrences) visit(entry.primitive, entry.context);
};

/** 让仅替换图元 `id` 的衍生场景复用源场景已校验的 `resourceMap`，避免重复执行慢路径 `visitSceneContent` */
export const sharePreparedSceneResources = (source: Scene, derived: Scene): Scene => {
  sharedResourceMapCache.set(derived, getSceneResourceMap(source));
  return derived;
};

/** 取得当前场景的有效资源索引，普通可变输入每次重新检查 */
export const getSceneResourceMap = (scene: Scene): ReadonlyMap<string, SceneResource> =>
  runtimeContentCache.get(scene)?.resourceMap ?? sharedResourceMapCache.get(scene) ?? readSceneResources(scene);

/** 递归判断图元列表（含嵌套分组、箭头标记与引用图案资源）是否传递包含动画 */
const hasAnimatedPrimitives = (
  primitives: ReadonlyArray<ScenePrimitive>,
  resources: ReadonlyMap<string, SceneResource>,
  cache: Map<string, boolean>,
): boolean =>
  primitives.some(primitive => {
    if (primitive.animations !== undefined && primitive.animations.length > 0) return true;
    if (primitive.type === 'group') return hasAnimatedPrimitives(primitive.children, resources, cache);
    if (primitive.type === 'text') return false;
    if (
      (isPaintResourceRef(primitive.fill) && hasAnimatedPatternResource(primitive.fill.id, resources, cache)) ||
      (isPaintResourceRef(primitive.stroke) && hasAnimatedPatternResource(primitive.stroke.id, resources, cache))
    ) {
      return true;
    }
    if (primitive.type === 'path') {
      return (
        (primitive.arrowStart !== undefined && hasAnimatedPrimitives(primitive.arrowStart.marker, resources, cache)) ||
        (primitive.arrowEnd !== undefined && hasAnimatedPrimitives(primitive.arrowEnd.marker, resources, cache))
      );
    }
    return false;
  });

/** 判断指定图案资源是否传递包含动画，并使用可选缓存避免循环引用与重复递归 */
export const hasAnimatedPatternResource = (
  resourceId: string,
  resources: ReadonlyMap<string, SceneResource>,
  cache: Map<string, boolean> = new Map(),
): boolean => {
  const cached = cache.get(resourceId);
  if (cached !== undefined) return cached;
  const resource = resources.get(resourceId);
  if (resource?.kind !== 'paint' || !('tile' in resource)) return false;
  cache.set(resourceId, false);
  const animated = hasAnimatedPrimitives(resource.tile.motif, resources, cache);
  cache.set(resourceId, animated);
  return animated;
};
