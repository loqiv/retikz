import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { Scene, ScenePrimitive, SceneResource } from './scene';

/** 遍历场景内容时的宿主、资源归属与位置上下文 */
export type SceneContentVisitContext = Readonly<{
  /** 当前使用处所属的宿主 */
  hostId: string | undefined;
  /** 是否位于箭头或 Pattern 内容中 */
  isResourceContent: boolean;
  /** 当前内容在 Scene 中的访问路径，用于定位错误 */
  scenePath: string;
}>;

/**
 * 遍历场景图元及其引用的资源内容，同时校验资源引用完整性与循环依赖
 * @param scene 包含 `primitives` 与 `resources` 的场景对象
 * @param visit 可选访问回调；省略时仅执行完整性与环路校验
 * @returns 当前场景声明的全部绘制与裁剪资源映射（按资源 ID 索引）
 * @throws 资源 ID 重复、引用缺失、资源类别不匹配或存在循环引用时抛出 `RetikzCoreError`
 */
export const visitSceneContent = (
  scene: Pick<Scene, 'primitives' | 'resources'>,
  visit?: (primitive: ScenePrimitive, context: SceneContentVisitContext) => void,
): ReadonlyMap<string, SceneResource> => {
  // 本次遍历的资源索引 Map，键为资源 id，值为资源对象
  const resourceMap = new Map<string, SceneResource>();
  // 当前递归链上的容器对象 Set（仅 group / pattern / arrow 可能形成环路），进入时加入、退出时移除
  const activeObjects = new Set<object>();

  // 抛出包含 Scene 内容位置的错误
  const throwSceneContentError = (scenePath: string, reason: string): never => {
    throw new RetikzCoreError(RetikzCoreErrorCode.Compile, `Scene content ${scenePath}: ${reason}`);
  };

  const { paints, clips } = scene.resources;
  for (const resource of paints) {
    if (resourceMap.has(resource.id)) throwSceneContentError(`resources.${resource.id}`, 'duplicate resource id');
    resourceMap.set(resource.id, resource);
  }
  for (const resource of clips) {
    if (resourceMap.has(resource.id)) throwSceneContentError(`resources.${resource.id}`, 'duplicate resource id');
    resourceMap.set(resource.id, resource);
  }

  // ⚡仅校验模式不构造 context 对象与 scenePath 诊断串，且仅对可能成环的容器对象（group/pattern/arrow）维护 Set，跳过普通叶图元 Set 读写
  if (visit === undefined) {
    const validatedObjects = new Set<object>();
    const pathSegments: Array<string | number> = [];
    const formatScenePath = (depth: number): string => {
      let current = `primitives[${pathSegments[0]}]`;
      for (let index = 1; index < depth; index++) {
        const segment = pathSegments[index];
        current += typeof segment === 'number' ? `[${segment}]` : `.${segment}`;
      }
      return current;
    };
    const assertResourceReference = (id: string, kind: SceneResource['kind'], depth: number): void => {
      const resource = resourceMap.get(id);
      if (resource === undefined || resource.kind !== kind) {
        return throwSceneContentError(formatScenePath(depth), `expected ${kind} resource '${id}'`);
      }
      if (resource.kind === 'paint' && 'tile' in resource) {
        if (activeObjects.has(resource))
          throwSceneContentError(formatScenePath(depth), 'cyclic content or resource dependency');
        if (validatedObjects.has(resource)) return;
        activeObjects.add(resource);
        try {
          pathSegments[depth] = `resource(${id})`;
          pathSegments[depth + 1] = 'motif';
          const motif = resource.tile.motif;
          for (let index = 0; index < motif.length; index++) {
            pathSegments[depth + 2] = index;
            assertPrimitive(motif[index], depth + 3);
          }
          validatedObjects.add(resource);
        } finally {
          activeObjects.delete(resource);
        }
      }
    };
    const assertArrow = (
      arrow: NonNullable<Extract<ScenePrimitive, { type: 'path' }>['arrowStart']>,
      field: 'arrowStart' | 'arrowEnd',
      depth: number,
    ): void => {
      pathSegments[depth] = field;
      if (activeObjects.has(arrow))
        throwSceneContentError(formatScenePath(depth + 1), 'cyclic content or resource dependency');
      if (validatedObjects.has(arrow)) return;
      activeObjects.add(arrow);
      try {
        pathSegments[depth + 1] = 'marker';
        const marker = arrow.marker;
        for (let index = 0; index < marker.length; index++) {
          pathSegments[depth + 2] = index;
          assertPrimitive(marker[index], depth + 3);
        }
        validatedObjects.add(arrow);
      } finally {
        activeObjects.delete(arrow);
      }
    };
    const assertPrimitive = (primitive: ScenePrimitive, depth: number): void => {
      if (primitive.type === 'text') return;
      if (primitive.type === 'group') {
        if (activeObjects.has(primitive))
          throwSceneContentError(formatScenePath(depth), 'cyclic content or resource dependency');
        if (validatedObjects.has(primitive)) return;
        activeObjects.add(primitive);
        try {
          if (primitive.clipRef !== undefined) assertResourceReference(primitive.clipRef, 'clip', depth);
          pathSegments[depth] = 'children';
          const children = primitive.children;
          for (let index = 0; index < children.length; index++) {
            pathSegments[depth + 1] = index;
            assertPrimitive(children[index], depth + 2);
          }
          validatedObjects.add(primitive);
        } finally {
          activeObjects.delete(primitive);
        }
        return;
      }

      const { fill, stroke } = primitive;
      if (typeof fill === 'object' && fill.kind === 'resourceRef') {
        pathSegments[depth] = 'fill';
        assertResourceReference(fill.id, 'paint', depth + 1);
      }
      if (typeof stroke === 'object' && stroke.kind === 'resourceRef') {
        pathSegments[depth] = 'stroke';
        assertResourceReference(stroke.id, 'paint', depth + 1);
      }
      if (primitive.type === 'path') {
        if (primitive.arrowStart !== undefined) assertArrow(primitive.arrowStart, 'arrowStart', depth);
        if (primitive.arrowEnd !== undefined) assertArrow(primitive.arrowEnd, 'arrowEnd', depth);
      }
    };
    const topPrimitives = scene.primitives;
    for (let index = 0; index < topPrimitives.length; index++) {
      pathSegments[0] = index;
      assertPrimitive(topPrimitives[index], 1);
    }
    return resourceMap;
  }

  // ⚡带回调遍历消除 withActiveObject 闭包、forEach 与双层对象展开，仅对容器对象做环路跟踪，按组复用路径前缀
  const visitResourceReference = (
    id: string,
    kind: SceneResource['kind'],
    hostId: string | undefined,
    scenePath: string,
  ): void => {
    const resource = resourceMap.get(id);
    if (resource === undefined || resource.kind !== kind) {
      throwSceneContentError(scenePath, `expected ${kind} resource '${id}'`);
      return;
    }
    if (resource.kind === 'paint' && 'tile' in resource) {
      if (activeObjects.has(resource)) throwSceneContentError(scenePath, 'cyclic content or resource dependency');
      activeObjects.add(resource);
      try {
        const motif = resource.tile.motif;
        const motifPrefix = `${scenePath}.resource(${id}).motif[`;
        for (let index = 0; index < motif.length; index++) {
          visitPrimitive(motif[index], hostId, true, `${motifPrefix}${index}]`);
        }
      } finally {
        activeObjects.delete(resource);
      }
    }
  };

  const visitArrow = (
    arrow: NonNullable<Extract<ScenePrimitive, { type: 'path' }>['arrowStart']>,
    field: 'arrowStart' | 'arrowEnd',
    hostId: string | undefined,
    scenePath: string,
  ): void => {
    const arrowPath = `${scenePath}.${field}`;
    if (activeObjects.has(arrow)) throwSceneContentError(arrowPath, 'cyclic content or resource dependency');
    activeObjects.add(arrow);
    try {
      const marker = arrow.marker;
      const markerPrefix = `${arrowPath}.marker[`;
      for (let index = 0; index < marker.length; index++) {
        visitPrimitive(marker[index], hostId, true, `${markerPrefix}${index}]`);
      }
    } finally {
      activeObjects.delete(arrow);
    }
  };

  const visitPrimitive = (
    primitive: ScenePrimitive,
    inheritedHostId: string | undefined,
    isResourceContent: boolean,
    scenePath: string,
  ): void => {
    const hostId = isResourceContent ? inheritedHostId : (primitive.id ?? inheritedHostId);
    if (primitive.type === 'group') {
      if (activeObjects.has(primitive)) throwSceneContentError(scenePath, 'cyclic content or resource dependency');
      activeObjects.add(primitive);
      try {
        visit(primitive, { hostId, isResourceContent, scenePath });
        if (primitive.clipRef !== undefined) visitResourceReference(primitive.clipRef, 'clip', hostId, scenePath);
        const children = primitive.children;
        const childPrefix = `${scenePath}.children[`;
        for (let index = 0; index < children.length; index++) {
          visitPrimitive(children[index], hostId, isResourceContent, `${childPrefix}${index}]`);
        }
      } finally {
        activeObjects.delete(primitive);
      }
      return;
    }

    visit(primitive, { hostId, isResourceContent, scenePath });
    if (primitive.type === 'text') return;

    const { fill, stroke } = primitive;
    if (typeof fill === 'object' && fill.kind === 'resourceRef') {
      visitResourceReference(fill.id, 'paint', hostId, `${scenePath}.fill`);
    }
    if (typeof stroke === 'object' && stroke.kind === 'resourceRef') {
      visitResourceReference(stroke.id, 'paint', hostId, `${scenePath}.stroke`);
    }
    if (primitive.type === 'path') {
      if (primitive.arrowStart !== undefined) visitArrow(primitive.arrowStart, 'arrowStart', hostId, scenePath);
      if (primitive.arrowEnd !== undefined) visitArrow(primitive.arrowEnd, 'arrowEnd', hostId, scenePath);
    }
  };

  const topPrimitives = scene.primitives;
  for (let index = 0; index < topPrimitives.length; index++) {
    visitPrimitive(topPrimitives[index], undefined, false, `primitives[${index}]`);
  }
  return resourceMap;
};
