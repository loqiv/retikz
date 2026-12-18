import type {
  CompositeChildHandle,
  CompositeStructureContext,
  CompositeOutputContext,
  CompositeLayoutContext,
  CompositeLayout,
  CompositeLayoutResult,
  CompositeOutput,
  CompositeLayoutRequest,
} from '@retikz/core';
import type { LayoutAlignmentGuide, LayoutAxisProposal } from '@retikz/core';
import {
  BuiltinLayoutAlignmentGuideName,
  LayoutAlignmentGuideDimension,
  LayoutAxisProposalKind,
  LayoutIntrinsicMode,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { resolveLayoutGuides } from '../_guides';
import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  alignResolvedLayoutSlot,
  boundedAxisProposal,
  compensatedLayoutSum,
  contentRectOf,
  createEffectiveLayoutItems,
  createLayoutContributionResult,
  exactAxisProposal,
  finalizeLayoutResult,
  findAlignmentGuidePosition,
  finiteAxisContentLimitOf,
  intrinsicAxisProposal,
  measureLayoutAxis,
  placedGuideCoordinate,
  requireSourceChildProbe,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
  calculateLayoutAxisSize,
  structuralGuideOffsetOf,
  translateLayoutRect,
} from '../_layout';
import { declareItems, itemPlacements, visualItems } from '../_layout/layout-session';
import type { LayoutRun, SelectedItem } from '../_layout/layout-session';
import type { OverlayArtifactPlacedItem } from './artifact';
import { createOverlayLayoutArtifact } from './artifact';
import type { OverlayHeightProfileItem, OverlayWidthProfileItem } from './layout';
import { placeOverlayItem, calculateOverlayHeight, calculateOverlayWidth, sortOverlayPaintOrder } from './layout';
import type { CanonicalOverlayLayout } from './resolve';
import { resolveOverlayLayout } from './resolve';
import { LayoutSizeParticipation, OverlayPlacementKind } from './schema';
import type { IROverlayLayout, OverlayLayoutArtifact } from './schema';

/** 已完成最终尺寸试算、对齐与坐标定位的叠放子项 */
type PlacedOverlayItem = Omit<OverlayArtifactPlacedItem, 'result'> & {
  result: SelectedItem;
  /** 生效的垂直对齐方式 */
  alignment: LayoutAlignmentWithBaseline;
};

/** 待测量与定位的叠放子项记录 */
type MeasuredOverlayItem = Pick<PlacedOverlayItem, 'authored' | 'sourceIndex'>;

/** 垂直测量阶段的返回结果，基线对齐子项保留完整试算结果，其余子项仅保留槽位高度 */
type OverlayYResult = SelectedItem | number;

/** 叠放容器单次编译内的测量上下文与结果缓存 */
type OverlayMeasureState = Readonly<{
  /** 核心编译器传入的求值上下文 */
  context: LayoutRun;
  /** 已补齐默认值的规范化叠放容器配置 */
  node: CanonicalOverlayLayout;
  /** 容器内容区域的有限水平宽度上限 */
  finiteXLimit: number | undefined;
  /** 容器内容区域的有限垂直高度上限 */
  finiteYLimit: number | undefined;
  /** 按子项与固有模式索引的水平槽位宽度缓存 */
  widthCache: Map<string, number>;
  /** 按子项与固有模式索引的垂直测量结果缓存 */
  yCache: Map<string, OverlayYResult>;
}>;

/** 计算共享基线目标所需的上下文输入 */
type InputOverlayBaselineTarget = Readonly<{
  /** 全部待定位的叠放子项列表 */
  measured: ReadonlyArray<MeasuredOverlayItem>;
  /** 按作者索引排列的最终布局探测结果 */
  finalResults: ReadonlyArray<SelectedItem>;
  /** 扣除内边距后的容器内容矩形 */
  content: BoundsRect;
  /** 容器默认垂直对齐方式 */
  alignItems: LayoutAlignmentWithBaseline;
}>;

/** 计算全部子项最终放置与基线校准所需的输入 */
type InputOverlayFinalPlacement = Readonly<{
  /** 规范化后的叠放容器配置 */
  node: CanonicalOverlayLayout;
  /** 全部待定位的叠放子项列表 */
  measured: ReadonlyArray<MeasuredOverlayItem>;
  /** 按作者索引排列的最终布局探测结果 */
  finalResults: ReadonlyArray<SelectedItem>;
  /** 扣除内边距后的容器内容矩形 */
  content: BoundsRect;
  /** 容器内已求解的首基线纵坐标 */
  firstTarget: number | undefined;
  /** 容器内已求解的末基线纵坐标 */
  lastTarget: number | undefined;
}>;

/**
 * 按子项索引与固有模式缓存并探测单个叠放子项的水平槽位宽度
 * @description 坐标定位子项若声明了显式宽高则按精确尺寸试算，否则按当前固有模式测量；对齐子项在容器存在有限垂直约束时扣除上下外边距作为垂直上限参考
 * @param state 当前叠放容器的测量上下文与缓存状态
 * @param item 待测量的叠放子项
 * @param mode 当前请求的固有尺寸测量模式
 * @returns 子项在当前模式下的水平槽位宽度
 */
const measureOverlayWidth = (
  state: OverlayMeasureState,
  item: MeasuredOverlayItem,
  mode: LayoutIntrinsicMode,
): number => {
  const cacheKey = `${item.sourceIndex}:${mode}`;
  const cached = state.widthCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const placement = item.authored.placement;
  const xProposal =
    placement.kind === OverlayPlacementKind.Positioned && placement.width !== undefined
      ? exactAxisProposal(placement.width)
      : intrinsicAxisProposal(mode);
  const yBasis =
    placement.kind === OverlayPlacementKind.Positioned
      ? placement.height === undefined
        ? intrinsicAxisProposal(LayoutIntrinsicMode.Natural)
        : exactAxisProposal(placement.height)
      : state.finiteYLimit === undefined
        ? intrinsicAxisProposal(LayoutIntrinsicMode.Natural)
        : boundedAxisProposal(Math.max(0, state.finiteYLimit - item.authored.margin.top - item.authored.margin.bottom));
  const probed = measureLayoutAxis(state.context, item.sourceIndex, { x: xProposal, y: yBasis }, 'x');
  state.widthCache.set(cacheKey, probed);
  return probed;
};

/**
 * 结合水平上下文约束探测并缓存单个叠放子项的垂直测量结果
 * @description 基线对齐子项保留完整 `SelectedItem` 以读取基线，其余子项仅缓存垂直槽位高度
 * @param state 当前叠放容器的测量上下文与缓存状态
 * @param item 待测量的叠放子项
 * @param mode 当前请求的固有尺寸测量模式
 * @returns 基线子项的完整试算结果，或其余子项的垂直槽位高度
 */
const measureOverlayY = (
  state: OverlayMeasureState,
  item: MeasuredOverlayItem,
  mode: LayoutIntrinsicMode,
): OverlayYResult => {
  const cacheKey = `${item.sourceIndex}:${mode}`;
  const cached = state.yCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const placement = item.authored.placement;
  let contextualX: LayoutAxisProposal;
  if (placement.kind === OverlayPlacementKind.Positioned || state.finiteXLimit === undefined) {
    contextualX = exactAxisProposal(measureOverlayWidth(state, item, mode));
  } else {
    const available = Math.max(0, state.finiteXLimit - item.authored.margin.left - item.authored.margin.right);
    const justify = item.authored.justifySelf ?? state.node.justifyItems;
    contextualX = justify === LayoutAlignment.Stretch ? exactAxisProposal(available) : boundedAxisProposal(available);
  }

  const yProposal =
    placement.kind === OverlayPlacementKind.Positioned && placement.height !== undefined
      ? exactAxisProposal(placement.height)
      : intrinsicAxisProposal(mode);
  const alignment = item.authored.alignSelf ?? state.node.alignItems;
  const probed: OverlayYResult =
    alignment === LayoutAlignmentWithBaseline.FirstBaseline || alignment === LayoutAlignmentWithBaseline.LastBaseline
      ? requireSourceChildProbe(state.context, item.sourceIndex, { x: contextualX, y: yProposal })
      : measureLayoutAxis(state.context, item.sourceIndex, { x: contextualX, y: yProposal }, 'y');
  state.yCache.set(cacheKey, probed);
  return probed;
};

/** 汇总参与尺寸计算的子项在指定固有模式下的内容宽度需求 */
const measureOverlayWidthDemand = (
  state: OverlayMeasureState,
  includedMeasured: ReadonlyArray<MeasuredOverlayItem>,
  mode: LayoutIntrinsicMode,
): number =>
  calculateOverlayWidth(
    includedMeasured.map((item): OverlayWidthProfileItem => ({
      placement: item.authored.placement,
      margin: item.authored.margin,
      offset: item.authored.offset,
      sizeParticipation: item.authored.sizeParticipation,
      slotWidth: measureOverlayWidth(state, item, mode),
    })),
  );

/** 汇总参与尺寸计算的子项在指定固有模式下的内容高度需求（含基线伸展） */
const measureOverlayHeightDemand = (
  state: OverlayMeasureState,
  includedMeasured: ReadonlyArray<MeasuredOverlayItem>,
  mode: LayoutIntrinsicMode,
): number =>
  calculateOverlayHeight(
    includedMeasured.map((item): OverlayHeightProfileItem => {
      const alignment = item.authored.alignSelf ?? state.node.alignItems;
      const base = {
        placement: item.authored.placement,
        margin: item.authored.margin,
        offset: item.authored.offset,
        sizeParticipation: item.authored.sizeParticipation,
      };
      if (
        alignment === LayoutAlignmentWithBaseline.FirstBaseline ||
        alignment === LayoutAlignmentWithBaseline.LastBaseline
      ) {
        return {
          ...base,
          alignment,
          yResult: measureOverlayY(state, item, mode) as SelectedItem,
        };
      }

      const measuredY = measureOverlayY(state, item, mode);
      return {
        ...base,
        alignment,
        slotHeight: typeof measuredY === 'number' ? measuredY : measuredY.slotSize.height,
      };
    }),
  ).height;

/**
 * 求解叠放容器在指定坐标轴上的最终分配尺寸
 * @description 优先使用尺寸策略与提议直接决定的已知值，否则按最小与自然内禀需求汇总两端内边距后裁决分配尺寸
 * @param state 当前叠放容器的测量上下文与缓存状态
 * @param includedMeasured 参与容器尺寸计算的叠放子项列表
 * @param axis 目标求解坐标轴
 * @returns 容器在该坐标轴上的最终分配尺寸
 */
const calculateOverlayAxisSize = (
  state: OverlayMeasureState,
  includedMeasured: ReadonlyArray<MeasuredOverlayItem>,
  axis: 'x' | 'y',
): number => {
  const { context, node } = state;
  const policy = node.size[axis];
  const proposal = context.proposal[axis];
  const knownSize = tryCalculateKnownLayoutAxisSize({ axis, policy, proposal });
  if (knownSize !== undefined) return knownSize;

  const startPadding = axis === 'x' ? node.padding.left : node.padding.top;
  const endPadding = axis === 'x' ? node.padding.right : node.padding.bottom;
  const measureDemand = axis === 'x' ? measureOverlayWidthDemand : measureOverlayHeightDemand;
  const needsMinimum =
    proposal.kind === LayoutAxisProposalKind.Intrinsic && proposal.mode === LayoutIntrinsicMode.Minimum;

  return calculateLayoutAxisSize({
    axis,
    policy,
    proposal,
    minimumContribution: needsMinimum
      ? compensatedLayoutSum([
          startPadding,
          measureDemand(state, includedMeasured, LayoutIntrinsicMode.Minimum),
          endPadding,
        ])
      : 0,
    naturalContribution: needsMinimum
      ? 0
      : compensatedLayoutSum([
          startPadding,
          measureDemand(state, includedMeasured, LayoutIntrinsicMode.Natural),
          endPadding,
        ]),
  }).allocationSize;
};

/**
 * 基于最终容器内容区对全部子项（含 `exclude`）执行最终布局探测
 * @description `positioned` 子项按显式宽高或自然缓存发起精确探测；`aligned` 子项按扣除 `margin` 后的可用空间发起 `exact`（`stretch`）或 `bounded` 探测
 * @param state 当前叠放容器的测量上下文与缓存状态
 * @param measured 全部叠放子项列表
 * @param content 扣除内边距后的容器内容矩形
 * @returns 按作者索引排列的最终布局探测结果列表
 */
const probeFinalOverlayItems = (
  state: OverlayMeasureState,
  measured: ReadonlyArray<MeasuredOverlayItem>,
  content: BoundsRect,
): Array<SelectedItem> =>
  measured.map(item => {
    const placement = item.authored.placement;
    if (placement.kind === OverlayPlacementKind.Positioned) {
      const targetWidth = placement.width ?? measureOverlayWidth(state, item, LayoutIntrinsicMode.Natural);
      const targetHeight =
        placement.height ??
        (() => {
          const measuredY = measureOverlayY(state, item, LayoutIntrinsicMode.Natural);
          return typeof measuredY === 'number' ? measuredY : measuredY.slotSize.height;
        })();
      return requireSourceChildProbe(state.context, item.sourceIndex, {
        x: exactAxisProposal(targetWidth),
        y: exactAxisProposal(targetHeight),
      });
    }

    const availableWidth = Math.max(0, content.width - item.authored.margin.left - item.authored.margin.right);
    const availableHeight = Math.max(0, content.height - item.authored.margin.top - item.authored.margin.bottom);
    const justify = item.authored.justifySelf ?? state.node.justifyItems;
    const align = item.authored.alignSelf ?? state.node.alignItems;

    return requireSourceChildProbe(state.context, item.sourceIndex, {
      x: justify === LayoutAlignment.Stretch ? exactAxisProposal(availableWidth) : boundedAxisProposal(availableWidth),
      y: align === LayoutAlignment.Stretch ? exactAxisProposal(availableHeight) : boundedAxisProposal(availableHeight),
    });
  });

/**
 * 计算参与指定基线对齐且计入容器尺寸的对齐子项共享基线纵坐标
 * @description 首基线从内容区顶部向下取最大上伸，末基线从内容区底部向上取最大下伸；无参与者时返回 `undefined`
 * @param name 目标内置基线名称（首基线或末基线）
 * @param input 测量子项、最终探测结果、内容区矩形与默认垂直对齐配置
 * @returns 相对叠放容器坐标系的共享基线纵坐标；无匹配参与者时为 `undefined`
 */
const calculateOverlayBaselineTarget = (
  name: BuiltinLayoutAlignmentGuideName,
  input: InputOverlayBaselineTarget,
): number | undefined => {
  const participants = input.measured.filter(
    item =>
      item.authored.placement.kind === OverlayPlacementKind.Aligned &&
      item.authored.sizeParticipation === LayoutSizeParticipation.Include &&
      (item.authored.alignSelf ?? input.alignItems) === name,
  );
  if (participants.length === 0) return undefined;

  if (name === BuiltinLayoutAlignmentGuideName.FirstBaseline) {
    let ascent = Number.NEGATIVE_INFINITY;
    for (const item of participants) {
      const candidate =
        item.authored.margin.top +
        structuralGuideOffsetOf(input.finalResults[item.sourceIndex], LayoutAlignmentGuideDimension.Y, name).offset;
      if (candidate > ascent) ascent = candidate;
    }
    return input.content.y + ascent;
  }

  let descent = Number.NEGATIVE_INFINITY;
  for (const item of participants) {
    const result = input.finalResults[item.sourceIndex];
    const candidate =
      item.authored.margin.bottom +
      result.slotSize.height -
      structuralGuideOffsetOf(result, LayoutAlignmentGuideDimension.Y, name).offset;
    if (candidate > descent) descent = candidate;
  }
  return input.content.y + input.content.height - descent;
};

/**
 * 计算全部子项的最终槽位与平移量，并对基线对齐的对齐子项按共享基线目标重校准纵坐标
 * @param input 容器配置、子项探测结果、内容区与首末基线目标
 * @returns 按作者声明顺序排列的已定位子项列表
 */
const placeFinalOverlayItems = ({
  node,
  measured,
  finalResults,
  content,
  firstTarget,
  lastTarget,
}: InputOverlayFinalPlacement): Array<PlacedOverlayItem> =>
  measured.map((item, sourceIndex) => {
    const authored = item.authored;
    const result = finalResults[sourceIndex];
    const justify = authored.justifySelf ?? node.justifyItems;
    const alignment = authored.alignSelf ?? node.alignItems;

    const geometry = placeOverlayItem({
      placement: authored.placement,
      content,
      margin: authored.margin,
      offset: authored.offset,
      justify,
      align: alignment,
      result,
    });

    let resolvedSlot =
      authored.placement.kind === OverlayPlacementKind.Positioned
        ? geometry.slot
        : translateLayoutRect(alignResolvedLayoutSlot(geometry.slot, result, justify, alignment), authored.offset);
    let y = geometry.translation.y;

    if (
      authored.placement.kind === OverlayPlacementKind.Aligned &&
      (alignment === LayoutAlignmentWithBaseline.FirstBaseline ||
        alignment === LayoutAlignmentWithBaseline.LastBaseline)
    ) {
      const guideName =
        alignment === LayoutAlignmentWithBaseline.FirstBaseline
          ? BuiltinLayoutAlignmentGuideName.FirstBaseline
          : BuiltinLayoutAlignmentGuideName.LastBaseline;
      const target =
        alignment === LayoutAlignmentWithBaseline.FirstBaseline
          ? (firstTarget ?? content.y)
          : (lastTarget ?? content.y + content.height);
      y = target - findAlignmentGuidePosition(result, LayoutAlignmentGuideDimension.Y, guideName).position;
      resolvedSlot = {
        ...resolvedSlot,
        y: target - structuralGuideOffsetOf(result, LayoutAlignmentGuideDimension.Y, guideName).offset,
      };
    }

    return {
      authored,
      sourceIndex,
      slotBounds: resolvedSlot,
      alignment,
      result,
      translation: { x: geometry.translation.x, y },
    };
  });

/**
 * 计算叠放容器对外暴露的首末基线引导列表
 * @description 仅由参与容器尺寸计算的对齐子项导出；存在共享基线目标时直接复用，否则按作者正序（首基线）或逆序（末基线）选取首个真实基线并回退到首项边界
 * @param placedBySource 按作者顺序排列的已定位叠放子项列表
 * @param firstTarget 容器内已求解的首基线纵坐标
 * @param lastTarget 容器内已求解的末基线纵坐标
 * @returns 对外发布的首末基线数组；无参与尺寸计算的对齐子项时返回 `undefined`
 */
const buildOutgoingAlignmentGuides = (
  placedBySource: ReadonlyArray<PlacedOverlayItem>,
  firstTarget: number | undefined,
  lastTarget: number | undefined,
): Array<LayoutAlignmentGuide> | undefined => {
  const alignedIncluded = placedBySource.filter(
    item =>
      item.authored.placement.kind === OverlayPlacementKind.Aligned &&
      item.authored.sizeParticipation === LayoutSizeParticipation.Include,
  );
  if (alignedIncluded.length === 0) return undefined;

  const outgoingCoordinate = (name: BuiltinLayoutAlignmentGuideName, baselineTarget: number | undefined): number => {
    if (baselineTarget !== undefined) return baselineTarget;
    if (name === BuiltinLayoutAlignmentGuideName.FirstBaseline) {
      for (const item of alignedIncluded) {
        const candidate = placedGuideCoordinate(item, name);
        if (candidate.real) return candidate.coordinate;
      }
      return placedGuideCoordinate(alignedIncluded[0], name).coordinate;
    }
    for (let index = alignedIncluded.length - 1; index >= 0; index -= 1) {
      const candidate = placedGuideCoordinate(alignedIncluded[index], name);
      if (candidate.real) return candidate.coordinate;
    }
    return placedGuideCoordinate(alignedIncluded[alignedIncluded.length - 1], name).coordinate;
  };

  return [
    {
      name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
      dimension: LayoutAlignmentGuideDimension.Y,
      position: outgoingCoordinate(BuiltinLayoutAlignmentGuideName.FirstBaseline, firstTarget),
    },
    {
      name: BuiltinLayoutAlignmentGuideName.LastBaseline,
      dimension: LayoutAlignmentGuideDimension.Y,
      position: outgoingCoordinate(BuiltinLayoutAlignmentGuideName.LastBaseline, lastTarget),
    },
  ];
};

/** Overlay `prepare` 阶段产出的容器结构与直接子项句柄 */
export type OverlayStructure = {
  node: CanonicalOverlayLayout;
  children: Array<CompositeChildHandle>;
};

/** Overlay `layout` 选中后传给 `compose` 的布局求解结果 */
export type OverlayLayoutOutput = {
  allocation: BoundsRect;
  content: BoundsRect;
  placedBySource: Array<PlacedOverlayItem>;
  alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
};

const calculateOverlayAllocation = (node: CanonicalOverlayLayout, context: LayoutRun) => {
  const knownContribution = tryCalculateKnownLayoutContribution(context, node.size);
  if (knownContribution !== undefined) return knownContribution;

  // 2. 准备测量上下文与缓存，按需依次求解水平与垂直分配尺寸
  const padding = node.padding;
  const measured: Array<MeasuredOverlayItem> = createEffectiveLayoutItems(node.children).map(
    (authored, sourceIndex) => ({ authored, sourceIndex }),
  );
  const includedMeasured = measured.filter(item => item.authored.sizeParticipation === LayoutSizeParticipation.Include);
  const state: OverlayMeasureState = {
    context,
    node,
    finiteXLimit: finiteAxisContentLimitOf(node.size, 'x', context.proposal.x, padding),
    finiteYLimit: finiteAxisContentLimitOf(node.size, 'y', context.proposal.y, padding),
    widthCache: new Map(),
    yCache: new Map(),
  };

  const width = calculateOverlayAxisSize(state, includedMeasured, 'x');
  if (context.evaluation.kind === 'contribution' && context.evaluation.axis === 'x')
    return { kind: 'contribution', contribution: { axis: 'x', width } } as const;

  const height = calculateOverlayAxisSize(state, includedMeasured, 'y');
  if (context.evaluation.kind === 'contribution') return createLayoutContributionResult(context, width, height);

  // 3. 确定容器内容区，执行最终探测、共享基线求解与逐项定位
  const allocation: BoundsRect = { x: 0, y: 0, width, height };
  const content = contentRectOf(allocation, padding);
  const finalResults = probeFinalOverlayItems(state, measured, content);
  const baselineInput: InputOverlayBaselineTarget = { measured, finalResults, content, alignItems: node.alignItems };
  const firstTarget = calculateOverlayBaselineTarget(BuiltinLayoutAlignmentGuideName.FirstBaseline, baselineInput);
  const lastTarget = calculateOverlayBaselineTarget(BuiltinLayoutAlignmentGuideName.LastBaseline, baselineInput);
  const placedBySource = placeFinalOverlayItems({ node, measured, finalResults, content, firstTarget, lastTarget });

  const alignmentGuides = buildOutgoingAlignmentGuides(placedBySource, firstTarget, lastTarget);
  return { allocation, content, placedBySource, alignmentGuides };
};

/** 规范化 Overlay 容器配置并声明稳定的直接子项句柄 */
export const prepareOverlay = (source: IROverlayLayout, context: CompositeStructureContext): OverlayStructure => ({
  node: resolveOverlayLayout(source),
  children: declareItems(source.children ?? [], context),
});

/** 按父级请求求解 Overlay 容器的尺寸贡献或完整局部布局 */
export const layoutOverlay = (
  { node, children }: OverlayStructure,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): CompositeLayoutResult<OverlayLayoutOutput> => {
  const result = calculateOverlayAllocation(node, {
    context,
    children,
    proposal: request.proposal,
    evaluation: request,
  });
  if ('contribution' in result) return result;

  return {
    kind: 'layout',
    layout: {
      allocationBounds: result.allocation,
      alignmentGuides: result.alignmentGuides,
      placements: itemPlacements(result.placedBySource),
      outputInput: result,
    },
  };
};

/** 按绘制层级放置已选 Overlay 子项并按需生成辅助线与布局产物 */
export const composeOverlay = (
  { node }: OverlayStructure,
  { outputInput: result }: CompositeLayout<OverlayLayoutOutput>,
  context: CompositeOutputContext,
): CompositeOutput<OverlayLayoutArtifact> => {
  const { allocation, content, placedBySource } = result;
  const paintOrder = sortOverlayPaintOrder(
    placedBySource.map(item => ({ sourceIndex: item.sourceIndex, zIndex: item.authored.zIndex })),
  );
  const outputChildren = paintOrder.map(sourceIndex => {
    const placed = placedBySource[sourceIndex];
    const output = context.placeChild(placed.result.selected);
    return context.createScope({ zIndex: placed.authored.zIndex }, [output]);
  });

  const guides = resolveLayoutGuides(context);
  const artifact =
    context.shouldCaptureArtifacts || guides !== undefined
      ? createOverlayLayoutArtifact({ placedBySource: visualItems(context, placedBySource), allocation, content })
      : undefined;
  return finalizeLayoutResult({
    context,
    children: outputChildren,
    allocation,
    overflow: node.overflow,
    ...(guides === undefined ? {} : { guides }),
    ...(artifact === undefined ? {} : { artifact }),
  });
};
