import type { Scene, ScenePrimitive } from '@retikz/core';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneCommit, SceneIdentity, SceneOutputPatch } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import type { InputRenderRuntimeConfig, PreparedSceneFrame, SceneIdentityMap, SceneRuntimeSnapshot } from '../_shared';
import type { SvgRendererOptions } from '../renderer';
import type { MutationJournal } from './dom';
import { createSvgElement, moveNode, reconcileElement } from './dom';
import type { SvgIdIndex } from './id-index';
import { buildSubtreeDescriptor, indexSubtreeElements, svgInsertSubtree } from './subtree-index';
import type { SvgElementMeta, SvgTargetIndex } from './target-index';

/** 缓存可安全执行实体级 DOM 补丁的场景，模块私有以避免外部改写 */
const simpleScenes = new WeakMap<Scene, boolean>();

export type ScenePatch = Extract<SceneCommit, { kind: 'patch' }>;

type PatchPrimitive =
  | ScenePrimitive
  | (Omit<Extract<ScenePrimitive, { type: 'group' }>, 'children'> & { children?: undefined });

/** 准备阶段已完成目标解析的实体级 DOM 变更指令 */
type PreparedEntityPatch =
  | Readonly<{ kind: 'remove'; element: SVGElement }>
  | Readonly<{ kind: 'move'; element: SVGElement; parent: Node; before: Node | null }>
  | Readonly<{
      kind: 'insert';
      element: SVGElement;
      parent: Node;
      before: Node | null;
      insertedTargets: ReadonlyArray<readonly [Element, SvgElementMeta]>;
    }>
  | Readonly<{
      kind: 'update';
      descriptor: SvgNode;
      element: SVGElement;
      existing: SVGElement;
      isGroup: boolean;
      targetMeta: SvgElementMeta;
    }>;

const hasPrimitiveAnimation = (primitive: PatchPrimitive): boolean =>
  (primitive.animations?.length ?? 0) > 0 ||
  (primitive.type === 'group' && (primitive.children?.some(child => hasPrimitiveAnimation(child)) ?? false));

const doesPrimitiveNeedDerivedResource = (primitive: PatchPrimitive): boolean => {
  switch (primitive.type) {
    case 'group':
      return (
        primitive.clipRef !== undefined ||
        (primitive.children?.some(child => doesPrimitiveNeedDerivedResource(child)) ?? false)
      );
    case 'path':
      return primitive.shadow !== undefined || primitive.arrowStart !== undefined || primitive.arrowEnd !== undefined;
    case 'rect':
    case 'ellipse':
      return primitive.shadow !== undefined;
    case 'text':
      return false;
  }
};

const toStandaloneUpdatePrimitive = (primitive: PatchPrimitive): ScenePrimitive =>
  primitive.type === 'group' ? { ...primitive, children: [] } : primitive;

const patchIntroducesComplexFeature = (patches: ReadonlyArray<SceneOutputPatch>): boolean => {
  for (const outputPatch of patches) {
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

/** 事务内的新宿主立即参与后续寻址；仅在提交或回滚时切换实际索引项 */
class StagedSvgElementIndex {
  private readonly edits = new Map<string, { identity: SceneIdentity; before?: SVGElement; next?: SVGElement }>();

  constructor(private readonly current: SceneIdentityMap<SVGElement>) {}

  get(identity: SceneIdentity): SVGElement | undefined {
    const entry = this.edits.get(encodePropertyPath(identity.path));
    return entry ? entry.next : this.current.get(identity);
  }

  set(identity: SceneIdentity, next?: SVGElement): void {
    const key = encodePropertyPath(identity.path);
    const prior = this.edits.get(key);
    this.edits.set(key, { identity, before: prior ? prior.before : this.current.get(identity), next });
  }

  delete(identity: SceneIdentity): void {
    this.set(identity);
  }

  isPrepared(identity: SceneIdentity): boolean {
    return this.edits.has(encodePropertyPath(identity.path));
  }

  publish(): void {
    this.apply('next');
  }

  restore(): void {
    this.apply('before');
  }

  private apply(side: 'before' | 'next'): void {
    for (const entry of this.edits.values()) {
      this.current.delete(entry.identity);
      const element = entry[side];
      if (element) this.current.set(entry.identity, element);
    }
  }
}

/** 标记场景为无动画无资源的简单场景，供后续实体级补丁快速放行 */
export const markSimpleScene = (scene: Scene): void => {
  simpleScenes.set(scene, true);
};

/** 判断场景是否满足实体级 DOM 补丁的前置条件（无动画、无资源与派生滤镜） */
export const canUseEntityPatch = (scene: Scene): boolean => {
  const cached = simpleScenes.get(scene);
  if (cached !== undefined) return cached;
  const supported =
    scene.animations.length === 0 &&
    scene.resources.paints.length === 0 &&
    scene.resources.clips.length === 0 &&
    !scene.primitives.some(
      primitive => hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive),
    );
  simpleScenes.set(scene, supported);
  return supported;
};

/** 判断当前提交补丁能否在简单场景上安全应用实体级 DOM 补丁 */
export const canApplyEntityPatch = (
  current: Scene | undefined,
  patch: ScenePatch | undefined,
  next: Scene,
): patch is ScenePatch => {
  if (current === undefined || patch === undefined || patch.root !== undefined || !canUseEntityPatch(current)) {
    return false;
  }

  const cached = simpleScenes.get(next);
  if (cached !== undefined) return cached;

  const supported =
    next.animations.length === 0 &&
    next.resources.paints.length === 0 &&
    next.resources.clips.length === 0 &&
    !patchIntroducesComplexFeature(patch.patches);
  simpleScenes.set(next, supported);
  return supported;
};

/** 准备局部纯属性更新列表；任一补丁不满足原地更新条件时返回 `undefined` 以回退常规路径 */
export const preparePureAttributeUpdates = (input: {
  host: SVGSVGElement;
  patch: ScenePatch;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: SvgRendererOptions;
  currentElements: SceneIdentityMap<SVGElement>;
}):
  | ReadonlyArray<
      Readonly<{ element: SVGElement; descriptor: SvgNode; reconcileChildren: boolean; targetMeta: SvgElementMeta }>
    >
  | undefined => {
  const { host, patch, snapshot, config, options, currentElements } = input;
  if (!patch.patches.every(item => item.kind === 'update')) return undefined;

  const updates: Array<
    Readonly<{ element: SVGElement; descriptor: SvgNode; reconcileChildren: boolean; targetMeta: SvgElementMeta }>
  > = [];
  for (const item of patch.patches) {
    const primitive = toStandaloneUpdatePrimitive(item.primitive);
    if (hasPrimitiveAnimation(primitive) || doesPrimitiveNeedDerivedResource(primitive)) {
      return undefined;
    }
    const element = currentElements.get(item.identity);
    if (!element || !host.contains(element)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG update target is missing');
    }
    const descriptor = buildSubtreeDescriptor(
      snapshot.scene.layout,
      primitive,
      config.animation,
      options.idPrefix,
      config.onWarn,
    );
    if (element.localName !== descriptor.tag) return undefined;
    updates.push({
      element,
      descriptor,
      reconcileChildren: item.primitive.type !== 'group',
      targetMeta: Object.freeze({
        identity: item.identity,
        semanticOwner: item.semanticOwner,
        ...(item.primitive.id === undefined ? {} : { publicId: item.primitive.id }),
      }),
    });
  }

  return updates;
};

/** 准备实体级 DOM 变更计划与候选元素索引 */
export const prepareEntityPatchPlan = (input: {
  host: SVGSVGElement;
  patch: ScenePatch;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: SvgRendererOptions;
  currentElements: SceneIdentityMap<SVGElement>;
  frame: Pick<PreparedSceneFrame, 'visitChanges'>;
}): Readonly<{
  patches: ReadonlyArray<PreparedEntityPatch>;
  removedTargets: ReadonlyArray<Element>;
  publish: () => void;
  restore: () => void;
}> => {
  const { host, patch, snapshot, config, options, currentElements, frame } = input;
  const candidates = new StagedSvgElementIndex(currentElements);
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
    if (outputPatch.kind === 'insert') {
      const subtree = svgInsertSubtree(outputPatch);
      const subtreeDescriptor = buildSubtreeDescriptor(
        snapshot.scene.layout,
        subtree.primitive,
        config.animation,
        options.idPrefix,
        config.onWarn,
      );
      const parent = elementFor(outputPatch.parent);
      const before = outputPatch.before ? elementFor(outputPatch.before) : null;
      const element = createSvgElement(host.ownerDocument, subtreeDescriptor);
      const insertedTargets = indexSubtreeElements(element, subtree, candidates);
      return { kind: 'insert', element, parent, before, insertedTargets };
    }
    const subtreeDescriptor = buildSubtreeDescriptor(
      snapshot.scene.layout,
      toStandaloneUpdatePrimitive(outputPatch.primitive),
      config.animation,
      options.idPrefix,
      config.onWarn,
    );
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
      targetMeta: Object.freeze({
        identity: outputPatch.identity,
        semanticOwner: outputPatch.semanticOwner,
        ...(outputPatch.primitive.id === undefined ? {} : { publicId: outputPatch.primitive.id }),
      }),
    };
  });
  const removedTargets: Array<Element> = [];
  frame.visitChanges((identity, _before, after) => {
    if (!after) {
      const removed = currentElements.get(identity);
      if (removed !== undefined) removedTargets.push(removed);
      candidates.delete(identity);
    }
  });
  return { patches, removedTargets, publish: () => candidates.publish(), restore: () => candidates.restore() };
};

/** 通过可逆变更日志原子应用已准备好的实体级 DOM 变更计划，并同步更新 `data-retikz-id` 与水合目标元数据索引 */
export const applyEntityPatchPlan = (
  plan: Readonly<{
    patches: ReadonlyArray<PreparedEntityPatch>;
    removedTargets: ReadonlyArray<Element>;
    publish: () => void;
    restore: () => void;
  }>,
  journal: MutationJournal,
  idIndex: SvgIdIndex,
  targetIndex: SvgTargetIndex,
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
      idIndex.removeSubtree(element, journal);
      continue;
    }

    if (prepared.kind === 'move') {
      moveNode(prepared.parent, prepared.element, prepared.before, journal);
      idIndex.reorderSubtree(prepared.element, journal);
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
      idIndex.insertSubtree(element, journal);
      targetIndex.insertEntries(prepared.insertedTargets, journal);
      continue;
    }

    const { existing, element } = prepared;
    const previousId = existing.getAttribute('data-retikz-id');
    if (element !== existing) {
      const parent = existing.parentNode!;
      journal.mutate(
        () => parent.replaceChild(element, existing),
        () => {
          if (element.parentNode === parent) parent.replaceChild(existing, element);
        },
      );
    } else {
      reconcileElement(existing, prepared.descriptor, journal, { reconcileChildren: !prepared.isGroup });
    }
    idIndex.updateElement(existing, previousId, element, element.getAttribute('data-retikz-id'), journal);
    targetIndex.updateElement(existing, element, prepared.targetMeta, journal);
  }
  targetIndex.removeElements(plan.removedTargets, journal);
  journal.mutate(plan.publish, plan.restore);
};
