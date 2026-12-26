import type { ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneOccurrence } from '@retikz/reconciler';

import { isTransformTrack } from '../../_animation';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import type { InputRenderRuntimeConfig } from '../config';
import type { SceneRuntimeSnapshot } from '../scene-frame';
import type { SceneIdentityMap } from '../shared';
import type { MutationJournal } from './dom';
import { createSvgElement, findElementCandidate, reconcileElement } from './dom';
import type { SvgSubtree, SvgSubtreeNode } from './subtree-index';
import { animationWrapperCount, buildRootDescriptorPlan, buildRootSubtree } from './subtree-index';

type ReconcilePrimitiveSubtreeInput = Readonly<{
  rootElement: SVGElement;
  rootDescriptor: SvgNode;
  subtree: SvgSubtree;
  config: InputRenderRuntimeConfig;
  currentElements: SceneIdentityMap<SVGElement>;
  indexedElements: ReadonlySet<SVGElement>;
  journal: MutationJournal;
}>;

type ReconcileFullIdentityDocumentInput = Readonly<{
  host: SVGSVGElement;
  descriptor: SvgNode;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  currentElements: SceneIdentityMap<SVGElement>;
  journal: MutationJournal;
  previouslyOwnedAttributes: ReadonlySet<string>;
  previouslyOwnedStyles: ReadonlySet<string>;
}>;

/** 移除 parent 下除保留单子外的所有多余节点并记录可逆 journal */
const pruneExtraWrapperChildren = (parent: SVGElement, desiredChild: SVGElement, journal: MutationJournal): void => {
  for (const child of Array.from(parent.childNodes)) {
    if (child === desiredChild) continue;
    const next = child.nextSibling;
    journal.mutate(
      () => child.remove(),
      () => parent.insertBefore(child, next),
    );
  }
};

/** 按 subtree identity 复用 occurrence 元素、逐层对账动画 wrapper 链并递归 reconcile group descendants */
const reconcilePrimitiveSubtree = (input: ReconcilePrimitiveSubtreeInput): void => {
  const { rootElement, rootDescriptor, subtree, config, currentElements, indexedElements, journal } = input;
  let topologyByPath: ReadonlyMap<string, SvgSubtreeNode> | undefined;

  const visit = (element: SVGElement, descriptor: SvgNode, primitive: ScenePrimitive, path: PropertyPath): void => {
    if (primitive.type !== 'group') {
      reconcileElement(element, descriptor, journal);
      return;
    }

    topologyByPath ??= new Map(subtree.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
    const wrapperCount = animationWrapperCount(primitive.animations, config, isTransformTrack);
    const svgCtor = element.ownerDocument.defaultView!.SVGElement;

    let currentDescriptor = descriptor;
    let currentElement = element;
    const wrapperLinks: Array<Readonly<{ parent: SVGElement; child: SVGElement }>> = [];

    // 逐层对账每个动画 wrapper `<g>`，结构变化时经 journal 建/拆中间层且不误复用已索引子图元
    for (let level = 0; level < wrapperCount; level += 1) {
      reconcileElement(currentElement, currentDescriptor, journal, { reconcileChildren: false });
      const nextDescriptor = currentDescriptor.children?.[0];
      if (nextDescriptor === undefined || typeof nextDescriptor === 'string') break;

      const existingChild = currentElement.firstChild;
      const canReuse =
        existingChild instanceof svgCtor &&
        !indexedElements.has(existingChild) &&
        existingChild.localName === nextDescriptor.tag;
      const nextElement = canReuse
        ? existingChild
        : createSvgElement(element.ownerDocument, { ...nextDescriptor, children: [] });
      if (!canReuse) {
        journal.mutate(
          () => currentElement.insertBefore(nextElement, existingChild),
          () => nextElement.remove(),
        );
      }

      wrapperLinks.push({ parent: currentElement, child: nextElement });
      currentDescriptor = nextDescriptor;
      currentElement = nextElement;
    }

    // 同步内层真实 group 自身的 transform / clip-path / data-retikz-id 等属性
    reconcileElement(currentElement, currentDescriptor, journal, { reconcileChildren: false });

    const desiredChildren = currentDescriptor.children ?? [];
    for (const [index, child] of primitive.children.entries()) {
      const childPath = [...path, 'children', index];
      const topology = topologyByPath.get(encodePropertyPath(childPath));
      if (index >= desiredChildren.length || topology === undefined) {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree topology is incomplete');
      }

      const childDescriptor = desiredChildren[index];
      if (typeof childDescriptor === 'string') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree topology is incomplete');
      }

      const current = currentElement.childNodes[index] ?? null;
      const indexed = currentElements.get(topology.identity);
      const candidate =
        indexed !== undefined && indexed.localName === childDescriptor.tag
          ? indexed
          : createSvgElement(element.ownerDocument, childDescriptor);
      if (candidate !== current) {
        const previousParent = candidate.parentNode;
        const previousNext = candidate.nextSibling;
        journal.mutate(
          () => currentElement.insertBefore(candidate, current),
          () => {
            if (previousParent === null) candidate.remove();
            else previousParent.insertBefore(candidate, previousNext);
          },
        );
      }

      visit(candidate, childDescriptor, child, childPath);
    }

    while (currentElement.childNodes.length > primitive.children.length) {
      const child = currentElement.childNodes[primitive.children.length];
      const next = child.nextSibling;
      journal.mutate(
        () => child.remove(),
        () => currentElement.insertBefore(child, next),
      );
    }

    for (let index = wrapperLinks.length - 1; index >= 0; index -= 1) {
      pruneExtraWrapperChildren(wrapperLinks[index].parent, wrapperLinks[index].child, journal);
    }
  };
  visit(rootElement, rootDescriptor, subtree.primitive, []);
};

/** 在 resource/layout/full reconcile 中按 `SceneIdentity` 保留稳定图元 occurrence，任一失败由同一 journal 逆序回滚 */
export const reconcileFullIdentityDocument = (input: ReconcileFullIdentityDocumentInput): void => {
  const {
    host,
    descriptor,
    snapshot,
    config,
    currentElements,
    journal,
    previouslyOwnedAttributes,
    previouslyOwnedStyles,
  } = input;
  reconcileElement(host, descriptor, journal, {
    preserveExternalAttributes: true,
    previouslyOwnedAttributes,
    previouslyOwnedStyles,
    reconcileChildren: false,
  });
  const plan = buildRootDescriptorPlan(snapshot, descriptor, config);
  const topologyByRoot = new Map<number, Array<SceneOccurrence>>();
  for (const node of snapshot.topology) {
    const rootIndex = node.primitivePath[1] as number;
    const topology = topologyByRoot.get(rootIndex);
    if (topology === undefined) topologyByRoot.set(rootIndex, [node]);
    else topology.push(node);
  }
  const indexedElements = new Set(
    snapshot.topology.flatMap(node => {
      const element = currentElements.get(node.identity);
      return element === undefined ? [] : [element];
    }),
  );

  for (let index = 0; index < plan.head.length; index += 1) {
    const descriptorNode = plan.head[index];
    const current = host.childNodes[index] ?? null;
    const existing = findElementCandidate(host, index, descriptorNode);
    const candidate = existing ?? createSvgElement(host.ownerDocument, descriptorNode);
    if (candidate !== current) {
      const previousParent = candidate.parentNode;
      const previousNext = candidate.nextSibling;
      journal.mutate(
        () => host.insertBefore(candidate, current),
        () => {
          if (previousParent === null) candidate.remove();
          else previousParent.insertBefore(candidate, previousNext);
        },
      );
    }

    if (existing !== undefined) reconcileElement(candidate, descriptorNode, journal);
  }

  let contentElement: SVGElement = host;
  const wrapperParents: Array<Readonly<{ parent: SVGElement; child: SVGElement }>> = [];

  for (let index = 0; index < plan.wrappers.length; index += 1) {
    const wrapperDescriptor = plan.wrappers[index];
    const childIndex = index === 0 ? plan.head.length : 0;
    const parentElement = contentElement;
    const current = parentElement.childNodes[childIndex] ?? null;
    const reusedWrapper =
      current instanceof host.ownerDocument.defaultView!.SVGElement &&
      !indexedElements.has(current) &&
      current.localName === wrapperDescriptor.tag;
    const candidate = reusedWrapper
      ? current
      : createSvgElement(host.ownerDocument, { ...wrapperDescriptor, children: [] });
    if (candidate !== current) {
      const previousParent = candidate.parentNode;
      const previousNext = candidate.nextSibling;
      journal.mutate(
        () => parentElement.insertBefore(candidate, current),
        () => {
          if (previousParent === null) candidate.remove();
          else previousParent.insertBefore(candidate, previousNext);
        },
      );
    }

    if (reusedWrapper) reconcileElement(candidate, wrapperDescriptor, journal, { reconcileChildren: false });
    wrapperParents.push(Object.freeze({ parent: parentElement, child: candidate }));
    contentElement = candidate;
  }

  snapshot.scene.primitives.forEach((_, index) => {
    const primitiveDescriptor = plan.primitives[index];
    const subtree = buildRootSubtree(snapshot, index, topologyByRoot.get(index) ?? []);
    const childIndex = plan.wrappers.length === 0 ? plan.head.length + index : index;
    const current = contentElement.childNodes[childIndex] ?? null;
    const indexed = currentElements.get(subtree.root);
    const candidate =
      indexed !== undefined && indexed.localName === primitiveDescriptor.tag
        ? indexed
        : createSvgElement(host.ownerDocument, primitiveDescriptor);
    if (candidate !== current) {
      const previousParent = candidate.parentNode;
      const previousNext = candidate.nextSibling;
      journal.mutate(
        () => contentElement.insertBefore(candidate, current),
        () => {
          if (previousParent === null) candidate.remove();
          else previousParent.insertBefore(candidate, previousNext);
        },
      );
    }

    reconcilePrimitiveSubtree({
      rootElement: candidate,
      rootDescriptor: primitiveDescriptor,
      subtree,
      config,
      currentElements,
      indexedElements,
      journal,
    });
  });
  const contentCount = plan.wrappers.length === 0 ? plan.head.length + plan.primitives.length : plan.primitives.length;

  while (contentElement.childNodes.length > contentCount) {
    const child = contentElement.childNodes[contentCount];
    const next = child.nextSibling;
    journal.mutate(
      () => child.remove(),
      () => contentElement.insertBefore(child, next),
    );
  }

  for (const { parent, child: desiredChild } of wrapperParents.toReversed()) {
    if (parent !== host) pruneExtraWrapperChildren(parent, desiredChild, journal);
  }

  if (plan.wrappers.length > 0) {
    const desiredTopCount = plan.head.length + 1;

    while (host.childNodes.length > desiredTopCount) {
      const child = host.childNodes[desiredTopCount];
      const next = child.nextSibling;
      journal.mutate(
        () => child.remove(),
        () => host.insertBefore(child, next),
      );
    }
  }
};
