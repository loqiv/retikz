import type {
  CompositeLayoutContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeLayout,
  CompositeOutputContext,
  LayoutChildPlacement,
  IRChild,
  IRPath,
  IRStep,
} from '@retikz/core';
import { resolveUniqueId } from '@retikz/foundation';
import { intrinsicLayoutProposal, calculateLayoutAxisSize } from '@retikz/layout';

import { RetikzStandardError, RetikzStandardErrorCode } from '../../_shared';
import type { SelectedCellContent } from '../_cell';
import { selectContent } from '../_cell';
import type { CanonicalTree, CanonicalTreeItem } from './resolve';
import { resolveTree } from './resolve';
import type { IRTree } from './schema';

/** 单个树节点及其整棵子树的测量与排布度量信息 */
export type MeasuredTreeItem = {
  /** 对应的规范化树节点；为 `null` 时表示用于维持兄弟对齐的空占位槽 */
  item: CanonicalTreeItem | null;
  /** 核心布局引擎对该节点的自然尺寸测量结果（空占位槽或 contribution 模式下为空） */
  result?: SelectedCellContent;
  /** 测量后的有序子节点列表 */
  children: Array<MeasuredTreeItem>;
  /** 当前节点所在层级深度，根节点为 `0` */
  depth: number;
  /** 供父子连线引用的节点标识；匿名节点使用内部生成的无冲突临时标识 */
  targetId: string;
  /** 以当前节点为根的子树在交叉轴方向占用的总跨度 */
  span: number;
  /** 当前节点中心在自身子树包络交叉轴上的相对位置 */
  cross: number;
  /** 直属子节点整体在当前子树包络交叉轴上的起始偏移 */
  childStart: number;
};

type TreeSelection = {
  nodes: Array<LayoutChildPlacement>;
  anonymous: Array<LayoutChildPlacement>;
  placed: Array<{ measured: MeasuredTreeItem }>;
};

/** 规范化树集合配置并生成稳定的布局结构输入 */
export const prepareTree = (source: IRTree): CanonicalTree => resolveTree(source);

/** 计算树集合的尺寸贡献或层级节点定位布局 */
export const layoutTree = (
  { root, emptyNode, scope, layout }: CanonicalTree,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): CompositeLayoutResult<TreeSelection> => {
  const horizontal = layout.direction === 'right' || layout.direction === 'left';
  const reverse = layout.direction === 'up' || layout.direction === 'left';
  const isContribution = request.kind === 'contribution';
  const scopedContext =
    scope.theme === undefined && scope.defaults === undefined
      ? context
      : context.withScope({
          ...(scope.theme === undefined ? {} : { theme: scope.theme }),
          ...(scope.defaults === undefined ? {} : { defaults: scope.defaults }),
        });
  const levels: Array<number> = [];
  const placed: Array<{ measured: MeasuredTreeItem; x: number; y: number }> = [];
  const explicitIds = new Set<string>();
  const collectIds = (item: CanonicalTreeItem | null) => {
    if (item === null) return;
    if (item.node.id !== undefined) explicitIds.add(item.node.id);
    item.children.forEach(collectIds);
  };
  collectIds(root);
  let nodeOrdinal = 0;
  let emptySlotSize: Readonly<{ width: number; height: number }> | undefined;
  const measureEmptySlotSize = (): Readonly<{ width: number; height: number }> => {
    if (emptySlotSize !== undefined) return emptySlotSize;
    const empty = scopedContext.getOrCreateChild('empty', () => emptyNode);
    const probe = scopedContext.tryMeasureChild(empty, intrinsicLayoutProposal('natural'), 'both');
    if (probe.kind === 'failed') return scopedContext.raise(probe.failure);
    emptySlotSize = { width: probe.result.width, height: probe.result.height };
    return emptySlotSize;
  };
  const measure = (item: CanonicalTreeItem | null, depth: number): MeasuredTreeItem => {
    let targetId = '';
    let result: SelectedCellContent | undefined;
    let slotWidth: number;
    let slotHeight: number;
    if (item === null) {
      const size = measureEmptySlotSize();
      slotWidth = size.width;
      slotHeight = size.height;
    } else {
      const index = nodeOrdinal++;
      targetId = item.node.id ?? resolveUniqueId('tree-node-' + index, explicitIds);
      const handle = scopedContext.getOrCreateChild('node:' + index, () => ({ ...item.node, id: targetId }));
      if (isContribution) {
        const probe = context.tryMeasureChild(handle, intrinsicLayoutProposal('natural'), 'both');
        if (probe.kind === 'failed') return context.raise(probe.failure);
        slotWidth = probe.result.width;
        slotHeight = probe.result.height;
      } else {
        result = selectContent(context, handle);
        slotWidth = result.slotSize.width;
        slotHeight = result.slotSize.height;
      }
    }
    const main = horizontal ? slotWidth : slotHeight;
    const cross = horizontal ? slotHeight : slotWidth;
    levels[depth] = Math.max(levels[depth] ?? 0, main);
    const measured: MeasuredTreeItem = {
      item,
      ...(result === undefined ? {} : { result }),
      children: [],
      depth,
      targetId,
      span: cross,
      cross: cross / 2,
      childStart: 0,
    };
    measured.children = (item?.children ?? []).map(child => measure(child, depth + 1));
    const childSpan =
      measured.children.reduce((sum, child) => sum + child.span, 0) +
      Math.max(0, measured.children.length - 1) * layout.siblingGap;
    const first = measured.children.at(0);
    const last = measured.children.at(-1);
    if (first !== undefined && last !== undefined) {
      // 只根据直属子槽根中心对齐父节点；子树仍以完整包络隔开
      const center = (first.cross + childSpan - last.span + last.cross) / 2;
      measured.childStart = Math.max(0, cross / 2 - center);
      measured.cross = center + measured.childStart;
      measured.span = Math.max(childSpan, center + cross / 2) + measured.childStart;
    }
    return measured;
  };
  const tree = root === null ? undefined : measure(root, 0);
  const mainSize = levels.reduce((sum, size) => sum + size, 0) + Math.max(0, levels.length - 1) * layout.levelGap;
  const width = horizontal ? mainSize : (tree?.span ?? 0);
  const height = horizontal ? (tree?.span ?? 0) : mainSize;
  const axis = (name: 'x' | 'y', natural: number) =>
    calculateLayoutAxisSize({
      axis: name,
      policy: { kind: 'content' },
      proposal: request.proposal[name],
      minimumContribution: natural,
      naturalContribution: natural,
    }).allocationSize;
  const allocationBounds = { x: 0, y: 0, width: axis('x', width), height: axis('y', height) };
  if (allocationBounds.width + 1e-8 < width || allocationBounds.height + 1e-8 < height)
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Tree allocation cannot fit its nodes and gaps.',
      details: { allocationBounds, width, height },
    });
  if (request.kind === 'contribution') {
    const evalAxis = request.axis;
    return {
      kind: 'contribution',
      contribution:
        evalAxis === 'x'
          ? { axis: 'x', width: allocationBounds.width }
          : evalAxis === 'y'
            ? { axis: 'y', height: allocationBounds.height }
            : { axis: 'both', width: allocationBounds.width, height: allocationBounds.height },
    };
  }
  const centers: Array<number> = [];
  let cursor = 0;
  for (const size of levels) {
    centers.push(cursor + size / 2);
    cursor += size + layout.levelGap;
  }
  const place = (item: MeasuredTreeItem, start: number) => {
    const cross = start + item.cross;
    const main = reverse ? mainSize - centers[item.depth] : centers[item.depth];
    placed.push({ measured: item, x: horizontal ? main : cross, y: horizontal ? cross : main });
    let offset = start + item.childStart;
    for (const child of item.children) {
      place(child, offset);
      offset += child.span + layout.siblingGap;
    }
  };
  if (tree !== undefined) place(tree, 0);
  const nodes: Array<LayoutChildPlacement> = [];
  const anonymous: Array<LayoutChildPlacement> = [];
  for (const { measured: item, x, y } of placed) {
    if (item.item === null || item.result === undefined) continue;
    const { result, item: treeItem } = item;
    const output = treeItem.node.id === undefined ? anonymous : nodes;
    output.push({
      layout: result.selected,
      environment: {
        transforms: [
          {
            kind: 'translate',
            x: x - result.slotSize.width / 2 - result.allocationBounds.x,
            y: y - result.slotSize.height / 2 - result.allocationBounds.y,
          },
        ],
      },
    });
  }
  return {
    kind: 'layout',
    layout: { allocationBounds, placements: [...nodes, ...anonymous], outputInput: { nodes, anonymous, placed } },
  };
};

/** 按树节点选定布局组装显式节点、匿名作用域、父子连线与整体标签输出 */
export const composeTree = (
  { scope, label }: CanonicalTree,
  { allocationBounds, outputInput: { nodes, anonymous, placed } }: CompositeLayout<TreeSelection>,
  context: CompositeOutputContext,
) => {
  const paths: Array<IRPath> = [];
  for (const { measured: parent } of placed) {
    if (parent.item === null) continue;
    for (const child of parent.children) {
      if (child.item === null || child.item.connection === false) continue;
      const { route, fraction, path } = child.item.connection;
      const from = { id: parent.targetId };
      const to = { id: child.targetId };
      const step: IRStep =
        route === 'straight'
          ? { type: 'step', kind: 'line', to }
          : route === '-|-' || route === '|-|'
            ? { type: 'step', kind: 'fold', via: route, ...(fraction === undefined ? {} : { fraction }), to }
            : { type: 'step', kind: 'fold', via: route, to };
      paths.push({ ...path, type: 'path', children: [{ type: 'step', kind: 'move', to: from }, step] });
    }
  }
  const children: Array<IRChild | ReturnType<typeof context.createScope>> = [
    ...nodes.map(item => context.placeChild(item.layout)),
    // 匿名节点与内部路径共享局部命名空间，显式节点仍可从外部引用
    context.createScope({ localNamespace: true }, [
      ...anonymous.map(item => context.placeChild(item.layout)),
      ...(paths.length === 0 ? [] : [context.createScope({ zIndex: -1 }, paths)]),
    ]),
  ];
  if (label !== undefined)
    children.push({
      type: 'node',
      shape: 'rectangle',
      position: [allocationBounds.width / 2, allocationBounds.height / 2],
      style: { fill: 'none', stroke: 'none', strokeWidth: 0 },
      layout: {
        minimumSize: { width: allocationBounds.width, height: allocationBounds.height },
        padding: 0,
        margin: 0,
      },
      label,
    });
  return {
    children: [context.createScope(scope, children)],
  };
};
