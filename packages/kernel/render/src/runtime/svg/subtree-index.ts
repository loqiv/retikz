import type { IRAnimationTrack, Scene, ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';
import type { SceneBinding, SceneIdentity, SceneOccurrence, SceneOutputPatch } from '@retikz/reconciler';

import { evaluateTrack, isAutoplayTrigger, isTransformTrack, sampleAnimationTrack } from '../../_animation';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import { buildSvgDocument } from '../../svg';
import type { InputRenderRuntimeConfig } from '../config';
import type { SvgRendererImmutableOptions } from '../renderer';
import type { SceneRuntimeSnapshot } from '../scene-frame';
import type { SceneIdentityMap } from '../shared';
import { createSceneIdentityMap } from '../shared';

/** SVG 用相对子树根的路径定位图元；根路径为空 */
export type SvgSubtreeNode = Pick<SceneBinding, 'identity'> & Readonly<{ primitivePath: PropertyPath }>;

/** SVG 局部更新所需的根图元及其身份索引 */
export type SvgSubtree = Readonly<{
  root: SceneIdentity;
  primitive: ScenePrimitive;
  topology: ReadonlyArray<SvgSubtreeNode>;
}>;

type SvgRootDescriptorPlan = Readonly<{
  /** defs/style 等 renderer-owned 资源头 */
  head: ReadonlyArray<SvgNode>;
  /** Scene root viewBox 动画产生的 camera wrapper 链 */
  wrappers: ReadonlyArray<SvgNode>;
  /** 与 snapshot 顶层 primitives 同序的 descriptors */
  primitives: ReadonlyArray<SvgNode>;
}>;

/** 统计当前播放或截帧配置下实际会物化的动画 wrapper */
export const animationWrapperCount = (
  tracks: ScenePrimitive['animations'] | Scene['animations'],
  config: InputRenderRuntimeConfig,
  matches: (track: IRAnimationTrack) => boolean,
): number => {
  const candidates = tracks?.filter(matches) ?? [];
  const snapshotAt = config.animation?.snapshotAt;
  if (snapshotAt !== undefined) {
    return candidates.filter(track => isAutoplayTrigger(track) && evaluateTrack(track, snapshotAt) !== null).length;
  }

  return config.animation?.enabled === false ? 0 : candidates.length;
};

/** 定位已匹配 DOM 中 transform 动画 wrapper 内真正承载 primitive children 的 descriptor 与元素 */
const unwrapPrimitiveContent = (
  primitive: ScenePrimitive,
  descriptor: SvgNode,
  element: SVGElement,
  config: InputRenderRuntimeConfig,
): Readonly<{ descriptor: SvgNode; element: SVGElement }> => {
  const wrapperCount = animationWrapperCount(primitive.animations, config, isTransformTrack);
  let contentDescriptor = descriptor;
  let contentElement = element;

  for (let index = 0; index < wrapperCount; index += 1) {
    const childDescriptor = contentDescriptor.children?.[0];
    const childElement = contentElement.firstElementChild;
    if (
      childDescriptor === undefined ||
      typeof childDescriptor === 'string' ||
      !(childElement instanceof element.ownerDocument.defaultView!.SVGElement)
    ) {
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

/** 拆分 SVG document 的资源头、camera wrapper 链与顶层 primitive descriptors */
export const buildRootDescriptorPlan = (
  snapshot: SceneRuntimeSnapshot,
  descriptor: SvgNode,
  config: InputRenderRuntimeConfig,
): SvgRootDescriptorPlan => {
  const children = (descriptor.children ?? []).filter((child): child is SvgNode => typeof child !== 'string');
  const snapshotAt = config.animation?.snapshotAt;
  const wrapperCount =
    snapshotAt === undefined && config.animation?.enabled === false
      ? 0
      : snapshot.scene.animations.filter(track => isMaterializedCameraTrack(track, snapshotAt)).length;
  if (wrapperCount === 0) {
    const headCount = children.length - snapshot.scene.primitives.length;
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
  if (primitives.length !== snapshot.scene.primitives.length) {
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper primitive count is invalid');
  }

  return { head, wrappers, primitives };
};

export const buildSubtreeDescriptor = (
  snapshot: SceneRuntimeSnapshot,
  subtree: SvgSubtree,
  config: InputRenderRuntimeConfig,
  options: SvgRendererImmutableOptions,
): SvgNode => {
  const descriptor = buildSvgDocument(
    {
      layout: snapshot.scene.layout,
      primitives: [subtree.primitive],
      resources: { paints: [], clips: [] },
      animations: [],
    },
    {
      idPrefix: options.idPrefix,
      animate: config.animation?.enabled,
      snapshotAt: config.animation?.snapshotAt,
    },
  );
  const child = descriptor.children?.at(-1);
  if (child === undefined || typeof child === 'string')
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG subtree descriptor is missing');

  return child;
};

/** 从完整 descriptor、DOM 与 topology 建立 SceneIdentity 元素索引 */
export const buildFullElementIndex = (
  host: SVGSVGElement,
  descriptor: SvgNode,
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  rootElement = host,
): SceneIdentityMap<SVGElement> => {
  const entries: Array<readonly [SceneIdentity, SVGElement]> = [[snapshot.root, rootElement]];
  const topologyByPath = new Map(snapshot.topology.map(node => [encodePropertyPath(node.primitivePath), node]));
  const plan = buildRootDescriptorPlan(snapshot, descriptor, config);
  let contentElement: SVGElement = host;
  if (plan.wrappers.length > 0) {
    const outer = host.children[plan.head.length];
    if (!(outer instanceof host.ownerDocument.defaultView!.SVGElement)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG camera wrapper element is missing');
    }

    contentElement = outer;

    for (let index = 1; index < plan.wrappers.length; index += 1) {
      const child = contentElement.firstElementChild;
      if (!(child instanceof host.ownerDocument.defaultView!.SVGElement)) {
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
    if (primitive.type !== 'group') return;

    const content = unwrapPrimitiveContent(primitive, primitiveDescriptor, element, config);
    const children = content.descriptor.children ?? [];
    primitive.children.forEach((child, index) => {
      const childElement = content.element.childNodes[index];
      if (index >= children.length || !(childElement instanceof host.ownerDocument.defaultView!.SVGElement)) {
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
    if (!(element instanceof host.ownerDocument.defaultView!.SVGElement)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG root topology element is missing');
    }

    visit(primitive, primitiveDescriptor, element, ['primitives', index]);
  });

  return createSceneIdentityMap(entries);
};

/** 把已 materialize 的无动画 subtree 写入候选 SceneIdentity 索引 */
export const indexSubtreeElements = (
  root: SVGElement,
  subtree: SvgSubtree,
  target: SceneIdentityMap<SVGElement>,
): void => {
  const topologyByPath = new Map(subtree.topology.map(node => [encodePropertyPath(node.primitivePath), node]));

  const visit = (primitive: ScenePrimitive, element: SVGElement, path: PropertyPath): void => {
    const topology = topologyByPath.get(encodePropertyPath(path));
    if (topology === undefined || !target.set(topology.identity, element)) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG candidate topology index is invalid');
    }

    if (primitive.type !== 'group') return;

    primitive.children.forEach((child, index) => {
      const childElement = element.childNodes[index];
      if (!(childElement instanceof element.ownerDocument.defaultView!.SVGElement)) {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG candidate group element is missing');
      }

      visit(child, childElement, [...path, 'children', index]);
    });
  };

  visit(subtree.primitive, root, []);
};

/** 从已按顶层 occurrence 分组的 topology 构建相对 subtree */
export const buildRootSubtree = (
  snapshot: SceneRuntimeSnapshot,
  index: number,
  rootTopology: ReadonlyArray<SceneOccurrence>,
): SvgSubtree => {
  const topology = rootTopology.map(node =>
    Object.freeze({
      identity: node.identity,
      primitivePath: Object.freeze(node.primitivePath.slice(2)),
    }),
  );
  const root = topology.find(node => node.primitivePath.length === 0);
  if (root === undefined || index < 0 || index >= snapshot.scene.primitives.length)
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG root subtree topology is missing');

  return Object.freeze({
    root: root.identity,
    primitive: snapshot.scene.primitives[index],
    topology: Object.freeze(topology),
  });
};

/** 从本次插入的子树生成 SVG 绑定所需的局部路径，不读取全帧拓扑 */
export const svgPatchSubtree = (patch: Extract<SceneOutputPatch, { kind: 'update' | 'insert' }>): SvgSubtree => {
  const subtree =
    patch.kind === 'insert'
      ? patch.subtree
      : {
          primitive: patch.primitive.type === 'group' ? { ...patch.primitive, children: [] } : patch.primitive,
          identities: [patch],
        };
  const topology: Array<SvgSubtreeNode> = [];
  const visit = (primitive: ScenePrimitive, primitivePath: PropertyPath) => {
    const { identity } = subtree.identities[topology.length];
    topology.push({ identity, primitivePath });
    if (primitive.type === 'group')
      primitive.children.forEach((child, i) => visit(child, [...primitivePath, 'children', i]));
  };
  visit(subtree.primitive, []);
  return { root: subtree.identities[0].identity, primitive: subtree.primitive, topology };
};
