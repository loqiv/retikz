import type {
  CompositeLayoutContext,
  LayoutChildHandle,
  LayoutProposal,
  LayoutAxisProposal,
  IRChild,
  LayoutMeasurementAxis,
  LayoutContribution,
} from '@retikz/core';
import { naturalLayoutProposal } from '@retikz/core';
import { calculateFlexLayout, LAYOUT_NAMESPACE, LayoutType } from '@retikz/layout';
import type { InputLayoutItem, IRFlexLayout, IRFlexLayoutItem } from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';

/** Diagram 外框中的具名区域标识 */
export type FoundationRegionKey = 'drawing' | 'legend' | 'title' | 'description';

/** 单个已定位外框区域的布局句柄、分配边界与局部平移坐标 */
export type FoundationRegion = {
  /** 区域角色标识 */
  key: FoundationRegionKey;
  /** 区域对应的已选子项布局句柄 */
  handle: LayoutChildHandle;
  /** 区域自身的局部布局分配边界 */
  allocationBounds: Readonly<BoundsRect>;
  /** 区域相对外框内容区原点的水平偏移 */
  x: number;
  /** 区域相对外框内容区原点的垂直偏移 */
  y: number;
};

/** 求解外框区域布局所需的树根、提案、绘图区句柄与约束信息 */
export type InputFoundationRegionsLayout = {
  root: IRChild;
  proposal: LayoutProposal;
  drawing: LayoutChildHandle;
  bounds: Readonly<BoundsRect>;
  singleHeading: FoundationRegionKey;
  requestedAxis?: LayoutMeasurementAxis;
};

type RegionSelection = { allocationBounds: Readonly<BoundsRect>; regions: Array<FoundationRegion> };

type RegionVisitNode = {
  child: IRChild;
  key: string;
  proposal: LayoutProposal;
  address: string;
  axis?: LayoutMeasurementAxis;
};

/** 按指定提案选定 Diagram 部件子项的布局句柄，探测失败时上报上下文 */
export const selectDiagramPart = (
  ctx: CompositeLayoutContext,
  key: string,
  child: IRChild,
  proposal: LayoutProposal = naturalLayoutProposal,
): LayoutChildHandle => {
  const position = ctx.getOrCreateChild(key, () => child);
  const result = ctx.tryLayoutChild(position, proposal);
  if (result.kind === 'failed') return ctx.raise(result.failure);
  return result.result;
};

/** 测量已选布局句柄的可见几何边界；空图元时返回零尺寸矩形 */
export const visualOf = (ctx: CompositeLayoutContext, handle: LayoutChildHandle): Readonly<BoundsRect> => {
  const bounds = ctx.tryMeasureVisualBounds(handle);
  if (bounds.kind === 'failed') return ctx.raise(bounds.failure);
  return bounds.result ?? { x: 0, y: 0, width: 0, height: 0 };
};

const isFlex = (child: IRChild): child is IRFlexLayout =>
  'namespace' in child && child.namespace === LAYOUT_NAMESPACE && child.type === LayoutType.Flex;

const createRegionSelection = (
  key: FoundationRegionKey,
  handle: LayoutChildHandle,
  allocationBounds: Readonly<BoundsRect>,
): RegionSelection => ({
  allocationBounds,
  regions: [{ key, handle, allocationBounds, x: 0, y: 0 }],
});

const calculateAxisSlotSize = (size: number, axis: LayoutAxisProposal): number =>
  axis.kind === 'exact'
    ? axis.value
    : axis.kind === 'range'
      ? Math.max(axis.min, Math.min(size, axis.max ?? Infinity))
      : size;

const createMeasuredSelection = (size: LayoutContribution): RegionSelection => ({
  allocationBounds: {
    x: 0,
    y: 0,
    width: 'width' in size ? size.width : 0,
    height: 'height' in size ? size.height : 0,
  },
  regions: [],
});

/** 以外框区域为直接子项；纯数值组只累加局部平移，不代理子项或读取产物 */
export const layoutFoundationRegions = (ctx: CompositeLayoutContext, input: InputFoundationRegionsLayout) => {
  const { root, proposal, drawing, bounds, singleHeading, requestedAxis } = input;
  const picture = createRegionSelection('drawing', drawing, bounds);
  // 降级只改变提案，不能用临时生成的 Flex / Scope 对象作组身份
  const groups: ReadonlyArray<unknown> = [bounds.width, bounds.height, singleHeading];

  const visitRegion = (context: CompositeLayoutContext, node: RegionVisitNode): RegionSelection => {
    const { child, key, proposal: request, address, axis: measure } = node;
    if (key === 'drawing' || (key === 'main' && !isFlex(child))) return picture;
    if (key === 'heading' && child.type === 'scope' && !('namespace' in child))
      return visitRegion(context.withScope(child), { ...node, child: child.children[0] });
    if (!isFlex(child)) {
      const role = key === 'heading' ? singleHeading : (key as FoundationRegionKey);
      if (measure) {
        const position = context.getOrCreateChild('frame:' + role, () => child);
        const answer = context.tryMeasureChild(position, request, measure);
        if (answer.kind === 'failed') return context.raise(answer.failure);
        return createMeasuredSelection(answer.result);
      }
      const handle = selectDiagramPart(context, 'frame:' + role, child, request);
      return createRegionSelection(role, handle, context.getAllocationBounds(handle));
    }
    const items: Array<InputLayoutItem<IRFlexLayoutItem, RegionSelection>> = (child.children ?? []).map(
      ({ child: source, ...props }) => {
        const evaluateChild = (childProposal: LayoutProposal, childAxis?: LayoutMeasurementAxis) =>
          visitRegion(context, {
            child: source,
            key: props.key!,
            proposal: childProposal,
            address: address + ':' + props.key,
            axis: childAxis,
          });
        return {
          ...props,
          layout: childProposal => {
            const selected = evaluateChild(childProposal);
            return { allocationBounds: selected.allocationBounds, selected };
          },
          measure: <TAxis extends LayoutMeasurementAxis>(childProposal: LayoutProposal, axis: TAxis) => {
            const size = evaluateChild(childProposal, axis).allocationBounds;
            const width = calculateAxisSlotSize(size.width, childProposal.x),
              height = calculateAxisSlotSize(size.height, childProposal.y);
            const answer: LayoutContribution =
              axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height };
            return answer as Extract<LayoutContribution, { axis: TAxis }>;
          },
        };
      },
    );
    const group = {
      groupKey: address,
      inputs: [...groups, child.direction, child.gap, ...items.flatMap(item => [item.key, item.alignSelf])],
      getOrCreateLayoutFact: context.getOrCreateLayoutFact,
    };
    if (measure)
      return createMeasuredSelection(
        calculateFlexLayout(group, child, items, { kind: 'contribution', proposal: request, axis: measure }),
      );
    const result = calculateFlexLayout(group, child, items, { kind: 'layout', proposal: request });
    return {
      allocationBounds: result.allocationBounds,
      regions: result.items.flatMap(({ translation, selected }) =>
        selected.regions.map(region => ({ ...region, x: region.x + translation.x, y: region.y + translation.y })),
      ),
    };
  };

  const result = visitRegion(ctx, { child: root, key: 'main', proposal, address: 'frame', axis: requestedAxis });
  return {
    ...result,
    slotSize: {
      width: calculateAxisSlotSize(result.allocationBounds.width, proposal.x),
      height: calculateAxisSlotSize(result.allocationBounds.height, proposal.y),
    },
  };
};
