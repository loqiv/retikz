import type { ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneOccurrence } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import type { SvgDocumentPlan } from '../../svg/document';
import type { SceneIdentityMap, SceneRuntimeSnapshot } from '../_shared';
import type { MutationJournal } from './dom';
import { createSvgElement, findElementCandidate, isSvgElement } from './dom';
import type { SvgSubtree, SvgSubtreeOccurrence } from './subtree-index';
import { buildRootSubtree } from './subtree-index';

type ReconcilePrimitiveSubtreeInput = Readonly<{
  rootElement: SVGElement;
  rootDescriptor: SvgNode;
  subtree: SvgSubtree;
  transformWrapperCounts: SvgDocumentPlan['transformWrapperCounts'];
  currentElements: SceneIdentityMap<SVGElement>;
  indexedElements: ReadonlySet<SVGElement>;
  journal: MutationJournal;
}>;

type ReconcileFullIdentityDocumentInput = Readonly<{
  host: SVGSVGElement;
  plan: SvgDocumentPlan;
  snapshot: SceneRuntimeSnapshot;
  currentElements: SceneIdentityMap<SVGElement>;
  journal: MutationJournal;
  previouslyOwnedAttributes: ReadonlySet<string>;
  previouslyOwnedStyles: ReadonlySet<string>;
}>;

/** 移除包装节点下除目标子元素外的多余节点，并将删除记录到可逆日志 */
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

/** 按子树身份复用图元元素、逐层同步动画包装分组并递归对账子图元 */
const reconcilePrimitiveSubtree = (input: ReconcilePrimitiveSubtreeInput): void => {
  const { rootElement, rootDescriptor, subtree, transformWrapperCounts, currentElements, indexedElements, journal } =
    input;
  let topologyByPath: ReadonlyMap<string, SvgSubtreeOccurrence> | undefined;

  const visit = (element: SVGElement, descriptor: SvgNode, primitive: ScenePrimitive, path: PropertyPath): void => {
    if (primitive.type !== 'group') {
      journal.reconcileElement(element, descriptor);
      return;
    }

    topologyByPath ??= new Map(subtree.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
    const wrapperCount = transformWrapperCounts.get(descriptor) ?? 0;

    let currentDescriptor = descriptor;
    let currentElement = element;
    const wrapperLinks: Array<Readonly<{ parent: SVGElement; child: SVGElement }>> = [];

    // 逐层对账每个动画 wrapper `<g>`，结构变化时经 journal 建/拆中间层且不误复用已索引子图元
    for (let level = 0; level < wrapperCount; level += 1) {
      journal.reconcileElement(currentElement, currentDescriptor, { reconcileChildren: false });
      const nextDescriptor = currentDescriptor.children?.[0];
      if (nextDescriptor === undefined || typeof nextDescriptor === 'string') break;

      const existingChild = currentElement.firstChild;
      const canReuse =
        isSvgElement(existingChild, element) &&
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
    journal.reconcileElement(currentElement, currentDescriptor, { reconcileChildren: false });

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
        journal.moveNode(currentElement, candidate, current);
      }

      visit(candidate, childDescriptor, child, childPath);
    }

    journal.truncateChildren(currentElement, primitive.children.length);

    for (let index = wrapperLinks.length - 1; index >= 0; index -= 1) {
      pruneExtraWrapperChildren(wrapperLinks[index].parent, wrapperLinks[index].child, journal);
    }
  };
  visit(rootElement, rootDescriptor, subtree.primitive, []);
};

/** 在全量文档对账中按 `SceneIdentity` 尽量保留稳定图元元素，任一步失败时由同一日志逆序回滚 */
export const reconcileFullIdentityDocument = (input: ReconcileFullIdentityDocumentInput): void => {
  const { host, plan, snapshot, currentElements, journal, previouslyOwnedAttributes, previouslyOwnedStyles } = input;
  journal.reconcileElement(host, plan.document, {
    preserveExternalAttributes: true,
    previouslyOwnedAttributes,
    previouslyOwnedStyles,
    reconcileChildren: false,
  });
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
      journal.moveNode(host, candidate, current);
    }

    if (existing !== undefined) journal.reconcileElement(candidate, descriptorNode);
  }

  let contentElement: SVGElement = host;
  const wrapperParents: Array<Readonly<{ parent: SVGElement; child: SVGElement }>> = [];

  for (let index = 0; index < plan.wrappers.length; index += 1) {
    const wrapperDescriptor = plan.wrappers[index];
    const childIndex = index === 0 ? plan.head.length : 0;
    const parentElement = contentElement;
    const current = parentElement.childNodes[childIndex] ?? null;
    const reusedWrapper =
      isSvgElement(current, host) && !indexedElements.has(current) && current.localName === wrapperDescriptor.tag;
    const candidate = reusedWrapper
      ? current
      : createSvgElement(host.ownerDocument, { ...wrapperDescriptor, children: [] });
    if (candidate !== current) {
      journal.moveNode(parentElement, candidate, current);
    }

    if (reusedWrapper) journal.reconcileElement(candidate, wrapperDescriptor, { reconcileChildren: false });
    wrapperParents.push({ parent: parentElement, child: candidate });
    contentElement = candidate;
  }

  snapshot.scene.primitives.forEach((_, index) => {
    const primitiveDescriptor = plan.primitives[index];
    const subtree = buildRootSubtree(snapshot.scene.primitives, index, topologyByRoot.get(index) ?? []);
    const childIndex = plan.wrappers.length === 0 ? plan.head.length + index : index;
    const current = contentElement.childNodes[childIndex] ?? null;
    const indexed = currentElements.get(subtree.root);
    const candidate =
      indexed !== undefined && indexed.localName === primitiveDescriptor.tag
        ? indexed
        : createSvgElement(host.ownerDocument, primitiveDescriptor);
    if (candidate !== current) {
      journal.moveNode(contentElement, candidate, current);
    }

    reconcilePrimitiveSubtree({
      rootElement: candidate,
      rootDescriptor: primitiveDescriptor,
      subtree,
      transformWrapperCounts: plan.transformWrapperCounts,
      currentElements,
      indexedElements,
      journal,
    });
  });
  const contentCount = plan.wrappers.length === 0 ? plan.head.length + plan.primitives.length : plan.primitives.length;

  journal.truncateChildren(contentElement, contentCount);

  for (const { parent, child: desiredChild } of wrapperParents.toReversed()) {
    if (parent !== host) pruneExtraWrapperChildren(parent, desiredChild, journal);
  }

  if (plan.wrappers.length > 0) {
    journal.truncateChildren(host, plan.head.length + 1);
  }
};
