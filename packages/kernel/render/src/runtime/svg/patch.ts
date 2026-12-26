import type { Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneCommit, SceneIdentity } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import type { InputRenderRuntimeConfig } from '../config';
import type { SvgRendererImmutableOptions } from '../renderer';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from '../scene-frame';
import type { SceneIdentityMap } from '../shared';
import type { MutationJournal } from './dom';
import { createSvgElement, reconcileElement } from './dom';
import { buildSubtreeDescriptor, indexSubtreeElements, svgPatchSubtree } from './subtree-index';

type PatchPrimitive =
  | ScenePrimitive
  | (Omit<Extract<ScenePrimitive, { type: 'group' }>, 'children'> & { children?: undefined });

export const hasPrimitiveAnimation = (primitive: PatchPrimitive): boolean =>
  (primitive.animations?.length ?? 0) > 0 ||
  (primitive.type === 'group' && (primitive.children?.some(child => hasPrimitiveAnimation(child)) ?? false));

export const doesPrimitiveNeedDerivedResource = (primitive: PatchPrimitive): boolean => {
  const candidate = primitive as PatchPrimitive & Readonly<Record<string, unknown>>;
  if (
    Reflect.get(candidate, 'shadow') !== undefined ||
    Reflect.get(candidate, 'clipRef') !== undefined ||
    Reflect.get(candidate, 'arrowStart') !== undefined ||
    Reflect.get(candidate, 'arrowEnd') !== undefined
  ) {
    return true;
  }

  if (primitive.type === 'group') {
    return primitive.children?.some(child => doesPrimitiveNeedDerivedResource(child)) ?? false;
  }

  return false;
};

/** 缓存可安全执行 entity 级 DOM patch 的 Scene，模块私有避免外部直接改写 */
const simpleScenes = new WeakMap<Scene, boolean>();

export const markSimpleScene = (scene: Scene): void => {
  simpleScenes.set(scene, true);
};

export const canUseEntityPatch = (snapshot: SceneRuntimeSnapshot): boolean => {
  const cached = simpleScenes.get(snapshot.scene);
  if (cached !== undefined) return cached;
  const supported =
    snapshot.scene.animations.length === 0 &&
    snapshot.scene.resources.paints.length === 0 &&
    snapshot.scene.resources.clips.length === 0 &&
    !snapshot.scene.primitives.some(
      primitive => hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive),
    );
  simpleScenes.set(snapshot.scene, supported);
  return supported;
};

export type ScenePatch = Extract<SceneCommit, { kind: 'patch' }>;

const patchIntroducesComplexFeature = (patch: ScenePatch): boolean => {
  for (const outputPatch of patch.patches) {
    const primitive =
      outputPatch.kind === 'insert'
        ? outputPatch.subtree.primitive
        : outputPatch.kind === 'update'
          ? outputPatch.primitive
          : undefined;
    if (primitive !== undefined && (hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive))) {
      return true;
    }
  }
  return false;
};

export const canApplyEntityPatch = (
  current: SceneRuntimeSnapshot | undefined,
  patch: ScenePatch | undefined,
  next: SceneRuntimeSnapshot,
): patch is ScenePatch => {
  if (current === undefined || patch === undefined || patch.root !== undefined || !canUseEntityPatch(current)) {
    return false;
  }

  const cached = simpleScenes.get(next.scene);
  if (cached !== undefined) return cached;

  const supported =
    next.scene.animations.length === 0 &&
    next.scene.resources.paints.length === 0 &&
    next.scene.resources.clips.length === 0 &&
    !patchIntroducesComplexFeature(patch);
  simpleScenes.set(next.scene, supported);
  return supported;
};

/** prepare 已解析完成、commit 无需再判断字段是否存在的 entity mutation plan */
type PreparedEntityPatch =
  | Readonly<{ kind: 'remove'; element: SVGElement }>
  | Readonly<({ kind: 'move' } | { kind: 'insert' }) & { element: SVGElement; parent: Node; before: Node | null }>
  | Readonly<{ kind: 'update'; descriptor: SvgNode; element: SVGElement; existing: SVGElement; isGroup: boolean }>;

/** 事务内的新宿主立即参与后续寻址；只在提交时切换实际索引项 */
const stageSvgElements = (current: SceneIdentityMap<SVGElement>) => {
  const edits = new Map<string, { identity: SceneIdentity; before?: SVGElement; next?: SVGElement }>();
  const get = (identity: SceneIdentity) => {
    const entry = edits.get(encodePropertyPath(identity.path));
    return entry ? entry.next : current.get(identity);
  };
  const put = (identity: SceneIdentity, next?: SVGElement) => {
    const key = encodePropertyPath(identity.path);
    const prior = edits.get(key);
    edits.set(key, { identity, before: prior ? prior.before : current.get(identity), next });
    return true;
  };
  const apply = (side: 'before' | 'next') => {
    for (const entry of edits.values()) {
      current.delete(entry.identity);
      const element = entry[side];
      if (element) current.set(entry.identity, element);
    }
  };
  return {
    get,
    set: put,
    delete: (id: SceneIdentity) => put(id),
    publish: () => apply('next'),
    restore: () => apply('before'),
    isPrepared: (identity: SceneIdentity) => edits.has(encodePropertyPath(identity.path)),
  };
};

/** 准备 entity 级 DOM 变更计划与候选元素索引 */
export const prepareEntityPatchPlan = (input: {
  host: SVGSVGElement;
  patch: ScenePatch;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: SvgRendererImmutableOptions;
  currentElements: SceneIdentityMap<SVGElement>;
  frame: Pick<PreparedSceneFrame, 'visitChanges'>;
}): Readonly<{ patches: ReadonlyArray<PreparedEntityPatch>; publish: () => void; restore: () => void }> => {
  const { host, patch, snapshot, config, options, currentElements, frame } = input;
  const candidates = stageSvgElements(currentElements);
  const elementFor = (identity: SceneIdentity) => {
    const element = candidates.get(identity);
    if (!element || (!candidates.isPrepared(identity) && element !== host && !host.contains(element)))
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG update target is missing');
    return element;
  };
  const patches: ReadonlyArray<PreparedEntityPatch> = patch.patches.map(outputPatch => {
    if (outputPatch.kind === 'remove') {
      const element = elementFor(outputPatch.identity);
      candidates.delete(outputPatch.identity);
      return { kind: 'remove', element };
    }
    if (outputPatch.kind === 'move')
      return {
        kind: 'move',
        element: elementFor(outputPatch.identity),
        parent: elementFor(outputPatch.parent),
        before: outputPatch.before ? elementFor(outputPatch.before) : null,
      };
    const subtree = svgPatchSubtree(outputPatch);
    const subtreeDescriptor = buildSubtreeDescriptor(snapshot, subtree, config, options);
    if (outputPatch.kind === 'insert') {
      const parent = elementFor(outputPatch.parent);
      const before = outputPatch.before ? elementFor(outputPatch.before) : null;
      const element = createSvgElement(host.ownerDocument, subtreeDescriptor);
      indexSubtreeElements(element, subtree, candidates);
      return { kind: 'insert', element, parent, before };
    }
    const existing = elementFor(outputPatch.identity);
    const element =
      existing.localName === subtreeDescriptor.tag ? existing : createSvgElement(host.ownerDocument, subtreeDescriptor);
    if (element !== existing) candidates.set(outputPatch.identity, element);
    return {
      kind: 'update',
      element,
      existing,
      descriptor: subtreeDescriptor,
      isGroup: outputPatch.primitive.type === 'group',
    };
  });
  frame.visitChanges((identity, _before, after) => {
    if (!after) candidates.delete(identity);
  });
  return { patches, publish: candidates.publish, restore: candidates.restore };
};

/** 按 mutation journal 原子应用已准备好的 entity DOM 变更计划 */
export const applyEntityPatchPlan = (
  plan: Readonly<{ patches: ReadonlyArray<PreparedEntityPatch>; publish: () => void; restore: () => void }>,
  journal: MutationJournal,
): void => {
  for (const prepared of plan.patches) {
    if (prepared.kind === 'remove') {
      const element = prepared.element;
      const parent = element.parentNode!;
      const next = element.nextSibling;
      journal.mutate(
        () => element.remove(),
        () => parent.insertBefore(element, next),
      );
      continue;
    }

    if (prepared.kind === 'move') {
      const element = prepared.element;
      const parent = prepared.parent;
      const before = prepared.before;
      const previousParent = element.parentNode;
      const previousNext = element.nextSibling;
      journal.mutate(
        () => parent.insertBefore(element, before),
        () => {
          if (previousParent === null) element.remove();
          else previousParent.insertBefore(element, previousNext);
        },
      );
      continue;
    }

    if (prepared.kind === 'insert') {
      const parent = prepared.parent;
      const before = prepared.before;
      const element = prepared.element;
      journal.mutate(
        () => parent.insertBefore(element, before),
        () => element.remove(),
      );
      continue;
    }

    const { existing, element } = prepared;
    if (element !== existing) {
      const parent = existing.parentNode!;
      journal.mutate(
        () => parent.replaceChild(element, existing),
        () => parent.replaceChild(existing, element),
      );
    } else {
      reconcileElement(existing, prepared.descriptor, journal, { reconcileChildren: !prepared.isGroup });
    }
  }
  journal.mutate(plan.publish, plan.restore);
};
