import type { SceneIdentity, SceneOccurrence } from '@retikz/reconciler';

import type { SvgNode } from '../../../svg';
import type { SvgDocumentPlan } from '../../../svg/document';
import { SceneIdentityMap } from '../../_shared';
import type { SceneRuntimeSnapshot } from '../../_shared';
import type { SvgDomNodeVisitor } from '../dom';
import type { GroupedSvgWaapiElements } from '../state';
import { SvgDomRegistry, SvgIdIndex, SvgTargetIndex } from '../state';

type DeferredHeadWaapi = Readonly<{
  element: Element;
  ownerId: string | undefined;
}>;

/**
 * 单趟 DOM 物化/对账访问者：在创建或同步 SVG 节点的同一趟遍历中，
 * 同步构建 `elements`、`idIndex`、`targetIndex`、WAAPI / CSS 动画元素与 `animationOwnerIndex`，
 * 彻底消除二次全树扫描与 `querySelectorAll`；无动画场景下零动画集合分配
 */
export class SvgMaterializeVisitor {
  private readonly elementEntries: Array<readonly [SceneIdentity, SVGElement]>;
  private readonly idIndex = new SvgIdIndex();
  private readonly targetIndex = new SvgTargetIndex();
  private readonly trackAnimations: boolean;
  private readonly cssAnimatedNodes: SvgDocumentPlan['cssAnimatedNodes'];
  private readonly firstIdentityByPublicId: Map<string, SceneIdentity> | undefined;
  private readonly headWaapi: Array<DeferredHeadWaapi> | undefined;
  private readonly rootWaapi: Array<Element> | undefined;
  private readonly bodyWaapiByIdentity: SceneIdentityMap<Array<Element>> | undefined;
  private readonly cssAnimatedElements: Array<Element> | undefined;
  private readonly animationOwnerIndex: Map<string, Array<Element>> | undefined;

  /** 传给 `plan.head`（`<style>` / `<defs>`）物化与对账的节点回调；无动画时为 `undefined` 零开销跳过 */
  readonly headNodeVisitor: SvgDomNodeVisitor | undefined;

  constructor(
    private readonly snapshot: SceneRuntimeSnapshot,
    plan: SvgDocumentPlan,
    rootElement: SVGElement,
  ) {
    this.elementEntries = [[snapshot.root, rootElement]];
    this.trackAnimations = plan.hasAnimations;
    this.cssAnimatedNodes = plan.cssAnimatedNodes;

    if (this.trackAnimations) {
      this.firstIdentityByPublicId = new Map();
      this.headWaapi = [];
      this.rootWaapi = [];
      this.bodyWaapiByIdentity = new SceneIdentityMap();
      this.cssAnimatedElements = [];
      this.animationOwnerIndex = new Map();
      this.headNodeVisitor = (node, element) => this.recordHeadNode(node, element);
    }
  }

  /** 登记场景根镜头包装 `<g>` 节点上的动画信息 */
  recordRootNode(node: SvgNode, element: SVGElement): void {
    if (!this.trackAnimations) return;
    this.recordAnimationOwner(node, element);
    if (this.cssAnimatedNodes.has(node)) this.cssAnimatedElements!.push(element);
    if (node.attrs['data-retikz-anim'] !== undefined) this.rootWaapi!.push(element);
  }

  /** 登记单个图元 occurrence 的外层 DOM 元素、固有水合元数据与内层 `data-retikz-id` 宿主 */
  recordOccurrence(occurrence: SceneOccurrence, outerElement: SVGElement, contentElement: SVGElement): void {
    this.elementEntries.push([occurrence.identity, outerElement]);
    this.targetIndex.set(
      outerElement,
      Object.freeze({
        identity: occurrence.identity,
        semanticOwner: occurrence.semanticOwner,
        ...(occurrence.publicId === undefined ? {} : { publicId: occurrence.publicId }),
      }),
    );

    if (occurrence.publicId !== undefined) {
      if (contentElement.getAttribute('data-retikz-id') === occurrence.publicId) {
        this.idIndex.append(occurrence.publicId, contentElement);
      }
      if (this.firstIdentityByPublicId !== undefined && !this.firstIdentityByPublicId.has(occurrence.publicId)) {
        this.firstIdentityByPublicId.set(occurrence.publicId, occurrence.identity);
      }
    }
  }

  /** 登记单个图元 occurrence 子树内任意节点的 WAAPI / CSS 动画与 `data-retikz-animation-owner` 归属信息 */
  recordOccurrenceNode(identity: SceneIdentity, node: SvgNode, element: SVGElement): void {
    if (!this.trackAnimations) return;
    this.recordAnimationOwner(node, element);
    if (this.cssAnimatedNodes.has(node)) this.cssAnimatedElements!.push(element);
    if (node.attrs['data-retikz-anim'] === undefined) return;

    const map = this.bodyWaapiByIdentity!;
    const list = map.get(identity);
    if (list === undefined) map.set(identity, [element]);
    else list.push(element);
  }

  /** 返回绑定到指定 occurrence 身份的节点回调；无动画时返回 `undefined` 避免闭包分配 */
  occurrenceNodeVisitor(identity: SceneIdentity): SvgDomNodeVisitor | undefined {
    if (!this.trackAnimations) return undefined;
    return (node, element) => this.recordOccurrenceNode(identity, node, element);
  }

  /** 汇总单趟收集结果，生成本帧的 `SvgDomRegistry` */
  finish(): SvgDomRegistry {
    const elements = new SceneIdentityMap(this.elementEntries);
    if (!this.trackAnimations) {
      return new SvgDomRegistry({ elements, idIndex: this.idIndex, targetIndex: this.targetIndex });
    }

    // 将 `<defs>` 内的跨树资源 WAAPI 元素按 `data-retikz-animation-owner` 归入首个同名宿主（保持 DOM 文档序在前）
    const headWaapiByIdentity = new SceneIdentityMap<Array<Element>>();
    const rootFromHead: Array<Element> = [];
    for (const entry of this.headWaapi!) {
      const ownerIdentity = entry.ownerId === undefined ? undefined : this.firstIdentityByPublicId!.get(entry.ownerId);
      if (ownerIdentity === undefined) {
        rootFromHead.push(entry.element);
        continue;
      }
      const list = headWaapiByIdentity.get(ownerIdentity);
      if (list === undefined) headWaapiByIdentity.set(ownerIdentity, [entry.element]);
      else list.push(entry.element);
    }

    const root = [...rootFromHead, ...this.rootWaapi!];
    const occurrences: Array<Readonly<{ identity: SceneIdentity; elements: ReadonlyArray<Element> }>> = [];
    for (const node of this.snapshot.topology) {
      const fromHead = headWaapiByIdentity.get(node.identity);
      const fromBody = this.bodyWaapiByIdentity!.get(node.identity);
      if (fromHead === undefined && fromBody === undefined) continue;
      occurrences.push({
        identity: node.identity,
        elements: fromHead === undefined ? fromBody! : fromBody === undefined ? fromHead : [...fromHead, ...fromBody],
      });
    }

    const waapi: GroupedSvgWaapiElements = { root, occurrences };
    return new SvgDomRegistry({
      elements,
      idIndex: this.idIndex,
      targetIndex: this.targetIndex,
      waapi,
      cssAnimatedElements: this.cssAnimatedElements,
      animationOwnerIndex: this.animationOwnerIndex,
    });
  }

  private recordHeadNode(node: SvgNode, element: SVGElement): void {
    const ownerId = this.recordAnimationOwner(node, element);
    if (this.cssAnimatedNodes.has(node)) this.cssAnimatedElements!.push(element);
    if (node.attrs['data-retikz-anim'] === undefined) return;
    this.headWaapi!.push({ element, ownerId });
  }

  private recordAnimationOwner(node: SvgNode, element: SVGElement): string | undefined {
    const rawOwner = node.attrs['data-retikz-animation-owner'];
    if (rawOwner === undefined) return undefined;
    const ownerId = String(rawOwner);
    const list = this.animationOwnerIndex!.get(ownerId);
    if (list === undefined) this.animationOwnerIndex!.set(ownerId, [element]);
    else list.push(element);
    return ownerId;
  }
}
