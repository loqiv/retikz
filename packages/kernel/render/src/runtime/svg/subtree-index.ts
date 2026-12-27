import type { ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';
import type { SceneBinding, SceneIdentity, SceneOccurrence, SceneOutputPatch } from '@retikz/reconciler';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import type { SvgDocumentPlan } from '../../svg/document';
import { buildSvgDocumentPlan } from '../../svg/document';
import { SceneIdentityMap } from '../_shared';
import type { InputRenderRuntimeConfig, RenderAnimationConfig, SceneRuntimeSnapshot } from '../_shared';
import { isSvgElement } from './dom';
import { SvgIdIndex } from './id-index';
import type { SvgElementMeta } from './target-index';
import { SvgTargetIndex } from './target-index';

/** SVG 子树拓扑条目：用相对子树根的路径定位图元身份与语义归属（根路径为空） */
export type SvgSubtreeOccurrence = Pick<SceneBinding, 'identity' | 'semanticOwner'> &
  Readonly<{ primitivePath: PropertyPath }>;

/** SVG 局部更新所需的根图元及其子树拓扑 */
export type SvgSubtree = Readonly<{
  root: SceneIdentity;
  primitive: ScenePrimitive;
  topology: ReadonlyArray<SvgSubtreeOccurrence>;
}>;

/** 按构建期记录的实际包装层数穿透变换动画 `<g>`，定位真正承载图元内容与子节点的描述节点和 SVG 元素 */
const unwrapPrimitiveContent = (
  primitive: ScenePrimitive,
  descriptor: SvgNode,
  element: SVGElement,
  transformWrapperCounts: SvgDocumentPlan['transformWrapperCounts'],
): Readonly<{ descriptor: SvgNode; element: SVGElement }> => {
  const wrapperCount = transformWrapperCounts.get(descriptor) ?? 0;

  for (let index = 0; index < wrapperCount; index += 1) {
    if (primitive.id !== undefined && descriptor.attrs['data-retikz-id'] === primitive.id) break;
    const childDescriptor = descriptor.children?.[0];
    const childElement = element.firstElementChild;
    if (childDescriptor === undefined || typeof childDescriptor === 'string' || !isSvgElement(childElement, element)) {
      break;
    }

    descriptor = childDescriptor;
    element = childElement;
  }

  return { descriptor, element };
};

/** 为单个简单图元或待插入子树构建局部 SVG 描述节点 */
export const buildSubtreeDescriptor = (
  layout: BoundsRect,
  primitive: ScenePrimitive,
  animation: RenderAnimationConfig | undefined,
  idPrefix: string,
  onWarn?: InputRenderRuntimeConfig['onWarn'],
): SvgNode => {
  const plan = buildSvgDocumentPlan(
    {
      layout,
      primitives: [primitive],
      resources: { paints: [], clips: [] },
      animations: [],
    },
    {
      idPrefix,
      animate: animation?.enabled,
      snapshotAt: animation?.snapshotAt,
      ...(onWarn === undefined ? {} : { onWarn }),
    },
  );
  const child = plan.primitives.at(0);
  if (child === undefined)
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree descriptor is missing');

  return child;
};

/** 根据构建期结构计划、SVG DOM 与场景拓扑一次遍历建立 `SceneIdentity`、`data-retikz-id` 与水合目标元数据索引 */
export const buildFullElementIndex = (
  host: SVGSVGElement,
  plan: SvgDocumentPlan,
  snapshot: SceneRuntimeSnapshot,
  rootElement = host,
): Readonly<{ elements: SceneIdentityMap<SVGElement>; idIndex: SvgIdIndex; targetIndex: SvgTargetIndex }> => {
  const entries: Array<readonly [SceneIdentity, SVGElement]> = [[snapshot.root, rootElement]];
  const idIndex = new SvgIdIndex();
  const targetIndex = new SvgTargetIndex();
  const topologyByPath = new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  let contentElement: SVGElement = host;
  if (plan.wrappers.length > 0) {
    const outer = host.children[plan.head.length];
    if (!isSvgElement(outer, host)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper element is missing');
    }

    contentElement = outer;

    for (let index = 1; index < plan.wrappers.length; index += 1) {
      const child = contentElement.firstElementChild;
      if (!isSvgElement(child, host)) {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper element chain is invalid');
      }

      contentElement = child;
    }
  }

  const visit = (
    primitive: ScenePrimitive,
    primitiveDescriptor: SvgNode,
    element: SVGElement,
    path: PropertyPath,
  ): void => {
    const topology = topologyByPath.get(encodePropertyPath(path));
    if (topology === undefined)
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG topology element is missing');

    entries.push([topology.identity, element]);
    targetIndex.set(
      element,
      Object.freeze({
        identity: topology.identity,
        semanticOwner: topology.semanticOwner,
        ...(topology.publicId === undefined ? {} : { publicId: topology.publicId }),
      }),
    );
    const content =
      primitive.type === 'group' || primitive.id !== undefined
        ? unwrapPrimitiveContent(primitive, primitiveDescriptor, element, plan.transformWrapperCounts)
        : undefined;
    if (
      primitive.id !== undefined &&
      content !== undefined &&
      content.element.getAttribute('data-retikz-id') === primitive.id
    ) {
      idIndex.append(primitive.id, content.element);
    }

    if (primitive.type !== 'group' || content === undefined) return;

    const children = content.descriptor.children ?? [];
    primitive.children.forEach((child, index) => {
      const childElement = content.element.childNodes[index];
      if (index >= children.length || !isSvgElement(childElement, host)) {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG group topology element is missing');
      }

      const childDescriptor = children[index];
      if (typeof childDescriptor === 'string') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG group topology element is missing');
      }

      visit(child, childDescriptor, childElement, [...path, 'children', index]);
    });
  };

  snapshot.scene.primitives.forEach((primitive, index) => {
    const primitiveDescriptor = plan.primitives[index];
    const element = contentElement.childNodes[index + (plan.wrappers.length === 0 ? plan.head.length : 0)];
    if (!isSvgElement(element, host)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG root topology element is missing');
    }

    visit(primitive, primitiveDescriptor, element, ['primitives', index]);
  });

  return { elements: new SceneIdentityMap(entries), idIndex, targetIndex };
};

/** 将已创建的无动画子树元素写入候选 `SceneIdentity` 索引，并返回对应的水合目标元数据列表 */
export const indexSubtreeElements = (
  root: SVGElement,
  subtree: SvgSubtree,
  target: Readonly<{ set: (identity: SceneIdentity, element: SVGElement) => unknown }>,
): Array<readonly [Element, SvgElementMeta]> => {
  const topologyByPath = new Map(subtree.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  const targetEntries: Array<readonly [Element, SvgElementMeta]> = [];

  const visit = (primitive: ScenePrimitive, element: SVGElement, path: PropertyPath): void => {
    const topology = topologyByPath.get(encodePropertyPath(path));
    if (topology === undefined) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG candidate topology index is invalid');
    }
    target.set(topology.identity, element);
    targetEntries.push([
      element,
      Object.freeze({
        identity: topology.identity,
        semanticOwner: topology.semanticOwner,
        ...(primitive.id === undefined ? {} : { publicId: primitive.id }),
      }),
    ]);

    if (primitive.type !== 'group') return;

    primitive.children.forEach((child, index) => {
      const childElement = element.childNodes[index];
      if (!isSvgElement(childElement, element)) {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG candidate group element is missing');
      }

      visit(child, childElement, [...path, 'children', index]);
    });
  };

  visit(subtree.primitive, root, []);
  return targetEntries;
};

/** 从按顶层图元分组的拓扑构建相对路径子树描述 */
export const buildRootSubtree = (
  primitives: ReadonlyArray<ScenePrimitive>,
  index: number,
  rootTopology: ReadonlyArray<SceneOccurrence>,
): SvgSubtree => {
  const topology: Array<SvgSubtreeOccurrence> = rootTopology.map(node => ({
    identity: node.identity,
    semanticOwner: node.semanticOwner,
    primitivePath: node.primitivePath.slice(2),
  }));
  const root = topology.find(node => node.primitivePath.length === 0);
  if (root === undefined || index < 0 || index >= primitives.length)
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG root subtree topology is missing');

  return {
    root: root.identity,
    primitive: primitives[index],
    topology,
  };
};

/** 从本次插入的子树生成 SVG 绑定所需的局部路径，不读取全帧拓扑 */
export const svgInsertSubtree = (patch: Extract<SceneOutputPatch, { kind: 'insert' }>): SvgSubtree => {
  const { subtree } = patch;
  const topology: Array<SvgSubtreeOccurrence> = [];
  const visit = (primitive: ScenePrimitive, primitivePath: PropertyPath) => {
    const { identity, semanticOwner } = subtree.identities[topology.length];
    topology.push({ identity, semanticOwner, primitivePath });
    if (primitive.type === 'group')
      primitive.children.forEach((child, i) => visit(child, [...primitivePath, 'children', i]));
  };
  visit(subtree.primitive, []);
  return { root: subtree.identities[0].identity, primitive: subtree.primitive, topology };
};
