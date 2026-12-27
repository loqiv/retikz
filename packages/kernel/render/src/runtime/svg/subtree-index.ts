import type { IRAnimationTrack, Scene, ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';
import type { SceneBinding, SceneIdentity, SceneOccurrence, SceneOutputPatch } from '@retikz/reconciler';

import { evaluateTrack, isAutoplayTrigger, isTransformTrack, sampleAnimationTrack } from '../../_animation';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import { buildSvgDocument } from '../../svg';
import { SceneIdentityMap } from '../_shared';
import type { InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../_shared';
import { isSvgElement } from './dom';
import { SvgIdIndex } from './id-index';
import type { SvgElementMeta } from './target-index';
import { SvgTargetIndex } from './target-index';

/** SVG 用相对子树根的路径定位图元；根路径为空 */
export type SvgSubtreeNode = Pick<SceneBinding, 'identity' | 'semanticOwner'> &
  Readonly<{ primitivePath: PropertyPath }>;

/** SVG 局部更新所需的根图元及其身份索引 */
export type SvgSubtree = Readonly<{
  root: SceneIdentity;
  primitive: ScenePrimitive;
  topology: ReadonlyArray<SvgSubtreeNode>;
}>;

type SvgRootDescriptorPlan = Readonly<{
  /** `<style>` 与 `<defs>` 等由渲染器托管的资源头节点 */
  head: ReadonlyArray<SvgNode>;
  /** 场景根 `viewBox` 动画生成的镜头包装分组链 */
  wrappers: ReadonlyArray<SvgNode>;
  /** 与快照顶层图元同序的描述节点列表 */
  primitives: ReadonlyArray<SvgNode>;
}>;

/** 统计图元在当前播放或截帧配置下实际会生成的变换动画包装分组层数 */
export const transformAnimationWrapperCount = (
  tracks: ScenePrimitive['animations'],
  animation: InputRenderRuntimeConfig['animation'],
): number => {
  const candidates = tracks?.filter(isTransformTrack) ?? [];
  const snapshotAt = animation?.snapshotAt;
  if (snapshotAt !== undefined) {
    return candidates.filter(track => isAutoplayTrigger(track) && evaluateTrack(track, snapshotAt) !== null).length;
  }

  return animation?.enabled === false ? 0 : candidates.length;
};

/** 穿过变换动画包装分组，定位真正承载图元子节点的描述节点与 SVG 元素 */
const unwrapPrimitiveContent = (
  primitive: ScenePrimitive,
  descriptor: SvgNode,
  element: SVGElement,
  animation: InputRenderRuntimeConfig['animation'],
): Readonly<{ descriptor: SvgNode; element: SVGElement }> => {
  const wrapperCount = transformAnimationWrapperCount(primitive.animations, animation);
  let contentDescriptor = descriptor;
  let contentElement = element;

  for (let index = 0; index < wrapperCount; index += 1) {
    if (primitive.id !== undefined && contentDescriptor.attrs['data-retikz-id'] === primitive.id) break;
    const childDescriptor = contentDescriptor.children?.[0];
    const childElement = contentElement.firstElementChild;
    if (childDescriptor === undefined || typeof childDescriptor === 'string' || !isSvgElement(childElement, element)) {
      break;
    }

    contentDescriptor = childDescriptor;
    contentElement = childElement;
  }

  return { descriptor: contentDescriptor, element: contentElement };
};

/** 判断 viewBox 镜头轨道在当前配置下是否会实际物化非退化 wrapper（与 keyframes.ts 口径一致） */
const isMaterializedCameraTrack = (track: IRAnimationTrack, snapshotAt: number | undefined): boolean => {
  if (track.property !== 'viewBox') return false;
  if (snapshotAt !== undefined) {
    if (!isAutoplayTrigger(track)) return false;
    const result = evaluateTrack(track, snapshotAt);
    if (!result || !Array.isArray(result.value)) return false;
    const [, , vw, vh] = result.value as Array<number>;
    return Boolean(vw && vh);
  }
  return sampleAnimationTrack(track).some(frame => {
    if (!Array.isArray(frame.value)) return false;
    const [, , vw, vh] = frame.value as Array<number>;
    return Boolean(vw && vh);
  });
};

/** 将完整 SVG 文档根节点拆分为资源头、镜头包装分组链与顶层图元描述列表 */
export const buildRootDescriptorPlan = (
  scene: Scene,
  descriptor: SvgNode,
  animation: InputRenderRuntimeConfig['animation'],
): SvgRootDescriptorPlan => {
  const children = (descriptor.children ?? []).filter((child): child is SvgNode => typeof child !== 'string');
  const snapshotAt = animation?.snapshotAt;
  const wrapperCount =
    snapshotAt === undefined && animation?.enabled === false
      ? 0
      : scene.animations.filter(track => isMaterializedCameraTrack(track, snapshotAt)).length;
  if (wrapperCount === 0) {
    const headCount = children.length - scene.primitives.length;
    if (headCount < 0)
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG root descriptor primitive count is invalid');

    return { head: children.slice(0, headCount), wrappers: [], primitives: children.slice(headCount) };
  }

  const head = children.slice(0, -1);
  let cursor = children.at(-1);
  const wrappers: Array<SvgNode> = [];

  for (let index = 0; index < wrapperCount; index += 1) {
    if (cursor === undefined)
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper descriptor is missing');

    wrappers.push(cursor);
    if (index < wrapperCount - 1) {
      const child = cursor.children?.[0];
      if (child === undefined || typeof child === 'string')
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper chain is invalid');

      cursor = child;
    }
  }

  const primitives = (cursor?.children ?? []).filter((child): child is SvgNode => typeof child !== 'string');
  if (primitives.length !== scene.primitives.length) {
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper primitive count is invalid');
  }

  return { head, wrappers, primitives };
};

export const buildSubtreeDescriptor = (
  layout: BoundsRect,
  primitive: ScenePrimitive,
  animation: InputRenderRuntimeConfig['animation'],
  idPrefix: string,
  onWarn?: InputRenderRuntimeConfig['onWarn'],
): SvgNode => {
  const descriptor = buildSvgDocument(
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
  const child = descriptor.children?.at(-1);
  if (child === undefined || typeof child === 'string')
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree descriptor is missing');

  return child;
};

/** 根据完整描述树、SVG DOM 与场景拓扑一次遍历建立 `SceneIdentity`、`data-retikz-id` 与水合目标元数据索引 */
export const buildFullElementIndex = (
  host: SVGSVGElement,
  descriptor: SvgNode,
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  rootElement = host,
): Readonly<{ elements: SceneIdentityMap<SVGElement>; idIndex: SvgIdIndex; targetIndex: SvgTargetIndex }> => {
  const entries: Array<readonly [SceneIdentity, SVGElement]> = [[snapshot.root, rootElement]];
  const idIndex = new SvgIdIndex();
  const targetIndex = new SvgTargetIndex();
  const topologyByPath = new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  const plan = buildRootDescriptorPlan(snapshot.scene, descriptor, config.animation);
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
        ? unwrapPrimitiveContent(primitive, primitiveDescriptor, element, config.animation)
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
  const topology: Array<SvgSubtreeNode> = rootTopology.map(node => ({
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
  const topology: Array<SvgSubtreeNode> = [];
  const visit = (primitive: ScenePrimitive, primitivePath: PropertyPath) => {
    const { identity, semanticOwner } = subtree.identities[topology.length];
    topology.push({ identity, semanticOwner, primitivePath });
    if (primitive.type === 'group')
      primitive.children.forEach((child, i) => visit(child, [...primitivePath, 'children', i]));
  };
  visit(subtree.primitive, []);
  return { root: subtree.identities[0].identity, primitive: subtree.primitive, topology };
};
