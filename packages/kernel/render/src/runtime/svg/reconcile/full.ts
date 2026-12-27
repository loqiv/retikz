import type { ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneOccurrence } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../../error';
import type { SvgNode } from '../../../svg';
import type { SvgDocumentPlan } from '../../../svg/document';
import type { SceneRuntimeSnapshot } from '../../_shared';
import type { MutationJournal } from '../dom';
import { createSvgElement, findElementCandidate, isSvgElement, isSvgSvgElement } from '../dom';
import type { SvgDomRegistry } from '../state';
import { SvgMaterializeVisitor } from './visitor';

type InputReconcileDocumentPlan = {
  host: SVGSVGElement;
  plan: SvgDocumentPlan;
  snapshot: SceneRuntimeSnapshot;
  previousRegistry: SvgDomRegistry | undefined;
  journal: MutationJournal;
  previouslyOwnedAttributes: ReadonlySet<string>;
  previouslyOwnedStyles: ReadonlySet<string>;
};

/** 空宿主首挂单趟物化产物（离屏根 `<svg>` 与同步产出的 `SvgDomRegistry`） */
export type MountedSvgDocumentPlan = {
  root: SVGSVGElement;
  registry: SvgDomRegistry;
};

/** 判定两条属性路径是否完全一致（避免常规先序遍历时调用 `encodePropertyPath`） */
const isPathEqual = (left: PropertyPath, right: PropertyPath): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

/**
 * 拓扑查找器：常规 DFS 先序拓扑下通过单游标 O(1) 零分配命中，
 * 仅在首次遇到乱序拓扑时懒建 `encodePropertyPath` 查找表
 */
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

/** 创建不包含子节点的单个 SVG 浅元素（用于镜头包装层与组变换包装层） */
const createShallowSvgElement = (document: Document, node: SvgNode): SVGElement =>
  createSvgElement(document, { ...node, children: undefined });

/** 沿变换动画包装层下钻指定层数，定位叶图元真正承载 `data-retikz-id` 的内层元素 */
const unwrapLeafContentElement = (
  outerElement: SVGElement,
  descriptor: SvgNode,
  options: Readonly<{ publicId: string | undefined; wrapperCount: number }>,
): SVGElement => {
  const { publicId, wrapperCount } = options;
  let currentDescriptor = descriptor;
  let currentElement = outerElement;
  for (let index = 0; index < wrapperCount; index += 1) {
    if (publicId !== undefined && currentDescriptor.attrs['data-retikz-id'] === publicId) break;
    const childDescriptor = currentDescriptor.children?.at(0);
    const childElement = currentElement.firstElementChild;
    if (
      childDescriptor === undefined ||
      typeof childDescriptor === 'string' ||
      !isSvgElement(childElement, outerElement)
    ) {
      break;
    }
    currentDescriptor = childDescriptor;
    currentElement = childElement;
  }
  return currentElement;
};

/** 空宿主首挂单趟物化：在离屏构建完整 SVG DOM 子树的同时产出 `SvgDomRegistry`，`prepare()` 调用不触碰真实宿主 */
export const mountDocumentPlan = (
  host: SVGSVGElement,
  plan: SvgDocumentPlan,
  snapshot: SceneRuntimeSnapshot,
): MountedSvgDocumentPlan => {
  const document = host.ownerDocument;
  const stagedHost = createShallowSvgElement(document, plan.document);
  if (!isSvgSvgElement(stagedHost, host)) {
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
  }

  const lookupTopology = createTopologyLookup(snapshot.topology);
  const visitor = new SvgMaterializeVisitor(snapshot, plan, host);
  const pathStack: Array<string | number> = [];

  for (const headNode of plan.head) {
    stagedHost.appendChild(createSvgElement(document, headNode, visitor.headNodeVisitor));
  }

  let contentParent: SVGElement = stagedHost;
  for (const wrapperNode of plan.wrappers) {
    const wrapperElement = createShallowSvgElement(document, wrapperNode);
    visitor.recordRootNode(wrapperNode, wrapperElement);
    contentParent.appendChild(wrapperElement);
    contentParent = wrapperElement;
  }

  const mountPrimitiveList = (
    parentElement: SVGElement,
    primitives: ReadonlyArray<ScenePrimitive>,
    descriptors: ReadonlyArray<SvgNode | string>,
  ): void => {
    const segment = parentElement === contentParent ? 'primitives' : 'children';
    for (let index = 0; index < primitives.length; index += 1) {
      const primitive = primitives[index];
      const descriptor = descriptors.at(index);
      if (descriptor === undefined || typeof descriptor === 'string') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG group topology element is missing');
      }

      pathStack.push(segment, index);
      const occurrence = lookupTopology(pathStack);
      if (occurrence === undefined) {
        pathStack.length -= 2;
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG topology element is missing');
      }

      const wrapperCount = plan.transformWrapperCounts.get(descriptor) ?? 0;

      if (primitive.type !== 'group') {
        const outerElement = createSvgElement(document, descriptor, visitor.occurrenceNodeVisitor(occurrence.identity));
        const contentElement =
          wrapperCount === 0
            ? outerElement
            : unwrapLeafContentElement(outerElement, descriptor, { publicId: primitive.id, wrapperCount });
        visitor.recordOccurrence(occurrence, outerElement, contentElement);
        parentElement.appendChild(outerElement);
        pathStack.length -= 2;
        continue;
      }

      let currentDescriptor = descriptor;
      let outerElement: SVGElement | undefined;
      let parentWrapper: SVGElement | undefined;

      for (let level = 0; level < wrapperCount; level += 1) {
        const wrapperElement = createShallowSvgElement(document, currentDescriptor);
        visitor.recordOccurrenceNode(occurrence.identity, currentDescriptor, wrapperElement);
        if (outerElement === undefined) outerElement = wrapperElement;
        if (parentWrapper !== undefined) parentWrapper.appendChild(wrapperElement);
        parentWrapper = wrapperElement;

        const nextDescriptor = currentDescriptor.children?.at(0);
        if (nextDescriptor === undefined || typeof nextDescriptor === 'string') {
          pathStack.length -= 2;
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG group wrapper descriptor is invalid');
        }
        currentDescriptor = nextDescriptor;
      }

      const groupElement = createShallowSvgElement(document, currentDescriptor);
      visitor.recordOccurrenceNode(occurrence.identity, currentDescriptor, groupElement);
      if (parentWrapper !== undefined) parentWrapper.appendChild(groupElement);
      const resolvedOuter = outerElement ?? groupElement;
      visitor.recordOccurrence(occurrence, resolvedOuter, groupElement);

      mountPrimitiveList(groupElement, primitive.children, currentDescriptor.children ?? []);
      parentElement.appendChild(resolvedOuter);
      pathStack.length -= 2;
    }
  };

  mountPrimitiveList(contentParent, snapshot.scene.primitives, plan.primitives);

  return { root: stagedHost, registry: visitor.finish() };
};

/**
 * 全量按身份单趟对账：通过 `MutationJournal` 原地复用并更新 DOM 元素的同时产出新帧 `SvgDomRegistry`；
 * 非空宿主首次水合（`previousRegistry === undefined`）时按标签与键回退复用已有 SSR 节点
 */
export const reconcileDocumentPlan = (input: InputReconcileDocumentPlan): SvgDomRegistry => {
  const { host, plan, snapshot, previousRegistry, journal, previouslyOwnedAttributes, previouslyOwnedStyles } = input;

  journal.reconcileElement(host, plan.document, {
    preserveExternalAttributes: true,
    previouslyOwnedAttributes,
    previouslyOwnedStyles,
    reconcileChildren: false,
  });

  const lookupTopology = createTopologyLookup(snapshot.topology);
  const visitor = new SvgMaterializeVisitor(snapshot, plan, host);
  const currentElements = previousRegistry?.elements;
  const pathStack: Array<string | number> = [];

  let indexedElementsCache: Set<SVGElement> | undefined;
  const getIndexedElements = (): ReadonlySet<SVGElement> => {
    if (indexedElementsCache !== undefined) return indexedElementsCache;
    indexedElementsCache = new Set<SVGElement>();
    if (currentElements !== undefined) {
      for (const node of snapshot.topology) {
        const element = currentElements.get(node.identity);
        if (element !== undefined) indexedElementsCache.add(element);
      }
    }
    return indexedElementsCache;
  };

  // 1. 对账 `<style>` / `<defs>` 资源头
  for (let index = 0; index < plan.head.length; index += 1) {
    const descriptorNode = plan.head[index];
    const current = host.childNodes[index] ?? null;
    const existing = findElementCandidate(host, index, descriptorNode);
    const candidate = existing ?? createSvgElement(host.ownerDocument, descriptorNode, visitor.headNodeVisitor);
    if (candidate !== current) {
      journal.moveNode(host, candidate, current);
    }
    if (existing !== undefined) {
      journal.reconcileElement(
        candidate,
        descriptorNode,
        visitor.headNodeVisitor === undefined ? undefined : { onNode: visitor.headNodeVisitor },
      );
    }
  }

  // 2. 对账根镜头 `viewBox` 包装链
  let contentParent: SVGElement = host;
  const wrapperParents: Array<Readonly<{ parent: SVGElement; child: SVGElement }>> = [];
  for (let index = 0; index < plan.wrappers.length; index += 1) {
    const wrapperDescriptor = plan.wrappers[index];
    const childIndex = index === 0 ? plan.head.length : 0;
    const parentElement = contentParent;
    const current = parentElement.childNodes[childIndex] ?? null;
    const reusedWrapper =
      isSvgElement(current, host) && !getIndexedElements().has(current) && current.localName === wrapperDescriptor.tag;
    const candidate = reusedWrapper ? current : createShallowSvgElement(host.ownerDocument, wrapperDescriptor);
    if (candidate !== current) {
      journal.moveNode(parentElement, candidate, current);
    }
    if (reusedWrapper) {
      journal.reconcileElement(candidate, wrapperDescriptor, { reconcileChildren: false });
    }
    visitor.recordRootNode(wrapperDescriptor, candidate);
    wrapperParents.push({ parent: parentElement, child: candidate });
    contentParent = candidate;
  }

  // 3. 按 `SceneIdentity`（首挂非空 SSR 宿主回退键/位匹配）单趟递归对账全部图元
  const reconcilePrimitiveList = (
    parentElement: SVGElement,
    primitives: ReadonlyArray<ScenePrimitive>,
    descriptors: ReadonlyArray<SvgNode | string>,
  ): void => {
    const isRootPrimitives = parentElement === contentParent;
    const segment = isRootPrimitives ? 'primitives' : 'children';
    const childOffset = isRootPrimitives && plan.wrappers.length === 0 ? plan.head.length : 0;

    for (let index = 0; index < primitives.length; index += 1) {
      const primitive = primitives[index];
      const descriptor = descriptors.at(index);
      if (descriptor === undefined || typeof descriptor === 'string') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree topology is incomplete');
      }

      pathStack.push(segment, index);
      const occurrence = lookupTopology(pathStack);
      if (occurrence === undefined) {
        pathStack.length -= 2;
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree topology is incomplete');
      }

      const childIndex = childOffset + index;
      const current = parentElement.childNodes[childIndex] ?? null;
      const indexed = currentElements?.get(occurrence.identity);
      const reused =
        indexed !== undefined && indexed.localName === descriptor.tag
          ? indexed
          : currentElements === undefined
            ? findElementCandidate(parentElement, childIndex, descriptor)
            : undefined;
      const wrapperCount = plan.transformWrapperCounts.get(descriptor) ?? 0;

      if (primitive.type !== 'group') {
        const onNode = visitor.occurrenceNodeVisitor(occurrence.identity);
        const candidate = reused ?? createSvgElement(host.ownerDocument, descriptor, onNode);
        if (candidate !== current) {
          journal.moveNode(parentElement, candidate, current);
        }
        if (reused !== undefined) {
          journal.reconcileElement(candidate, descriptor, onNode === undefined ? undefined : { onNode });
        }
        const contentElement =
          wrapperCount === 0
            ? candidate
            : unwrapLeafContentElement(candidate, descriptor, { publicId: primitive.id, wrapperCount });
        visitor.recordOccurrence(occurrence, candidate, contentElement);
        pathStack.length -= 2;
        continue;
      }

      const outerElement = reused ?? createShallowSvgElement(host.ownerDocument, descriptor);
      if (outerElement !== current) {
        journal.moveNode(parentElement, outerElement, current);
      }

      let currentDescriptor = descriptor;
      let currentElement = outerElement;
      let currentWasReused = reused !== undefined;
      const wrapperLinks: Array<Readonly<{ parent: SVGElement; child: SVGElement }>> | undefined =
        wrapperCount > 0 ? [] : undefined;

      for (let level = 0; level < wrapperCount; level += 1) {
        if (currentWasReused) {
          journal.reconcileElement(currentElement, currentDescriptor, { reconcileChildren: false });
        }
        visitor.recordOccurrenceNode(occurrence.identity, currentDescriptor, currentElement);

        const nextDescriptor = currentDescriptor.children?.at(0);
        if (nextDescriptor === undefined || typeof nextDescriptor === 'string') break;

        const existingChild = currentElement.firstChild;
        const canReuseChild =
          currentWasReused &&
          isSvgElement(existingChild, host) &&
          !getIndexedElements().has(existingChild) &&
          existingChild.localName === nextDescriptor.tag;
        const nextElement = canReuseChild ? existingChild : createShallowSvgElement(host.ownerDocument, nextDescriptor);
        if (!canReuseChild) {
          journal.mutate(
            () => currentElement.insertBefore(nextElement, existingChild),
            () => nextElement.remove(),
          );
        }

        wrapperLinks!.push({ parent: currentElement, child: nextElement });
        currentDescriptor = nextDescriptor;
        currentElement = nextElement;
        currentWasReused = canReuseChild;
      }

      if (currentWasReused) {
        journal.reconcileElement(currentElement, currentDescriptor, { reconcileChildren: false });
      }
      visitor.recordOccurrenceNode(occurrence.identity, currentDescriptor, currentElement);
      visitor.recordOccurrence(occurrence, outerElement, currentElement);

      reconcilePrimitiveList(currentElement, primitive.children, currentDescriptor.children ?? []);
      journal.truncateChildren(currentElement, primitive.children.length);

      if (wrapperLinks !== undefined) {
        for (let linkIndex = wrapperLinks.length - 1; linkIndex >= 0; linkIndex -= 1) {
          journal.pruneOtherChildren(wrapperLinks[linkIndex].parent, wrapperLinks[linkIndex].child);
        }
      }
      pathStack.length -= 2;
    }
  };

  reconcilePrimitiveList(contentParent, snapshot.scene.primitives, plan.primitives);

  const contentCount = plan.wrappers.length === 0 ? plan.head.length + plan.primitives.length : plan.primitives.length;
  journal.truncateChildren(contentParent, contentCount);

  for (let index = wrapperParents.length - 1; index >= 0; index -= 1) {
    const { parent, child: desiredChild } = wrapperParents[index];
    if (parent !== host) journal.pruneOtherChildren(parent, desiredChild);
  }
  if (plan.wrappers.length > 0) {
    journal.truncateChildren(host, plan.head.length + 1);
  }

  return visitor.finish();
};
