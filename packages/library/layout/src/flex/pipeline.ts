import type {
  CompositeChildHandle,
  CompositeStructureContext,
  CompositeContextKey,
  CompositeOutputContext,
  CompositeLayoutContext,
  CompositeLayout,
  CompositeLayoutResult,
  CompositeOutput,
} from '@retikz/core';
import { createCompositeContextKey } from '@retikz/core';
import type { CompositeLayoutRequest, LayoutContribution } from '@retikz/core';
import type { LayoutAlignmentGuide, LayoutProposal } from '@retikz/core';
import {
  BuiltinLayoutAlignmentGuideName,
  LayoutAlignmentGuideDimension,
  LayoutAxisProposalKind,
  LayoutIntrinsicMode,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { resolveLayoutGuides } from '../_guides';
import type { LayoutAxisSpan } from '../_layout';
import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  LayoutAxisSizeKind,
  boundedAxisProposal,
  compensatedLayoutSum,
  contentRectOf,
  createKeyedLayoutItems,
  createLayoutContributionResult,
  exactAxisProposal,
  finalizeLayoutResult,
  finiteAxisContentLimitOf,
  intrinsicAxisProposal,
  singleAxisContribution,
  rectAxis,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
  calculateLayoutAxisSize,
  calculateOutgoingPlacedGuide,
  structuralGuideOffsetOf,
} from '../_layout';
import { layoutItemPlacementsKey } from '../_layout/group';
import type {
  GroupDemand,
  ItemGeometry,
  LayoutGroupContext,
  InputLayoutItem,
  LayoutGroupResult,
  LayoutGroupCalculator,
} from '../_layout/group';
import { createDefinitionDemand, buildLayoutGroupResult, createNumericDemand } from '../_layout/group';
import { declareItems, itemPlacements, placeItems, visualItems } from '../_layout/layout-session';
import type { SelectedItem } from '../_layout/layout-session';
import { createFlexLayoutArtifact } from './artifact';
import {
  formFlexLines,
  positionFlexLines,
  calculateFlexLineCrossMetrics,
  calculateFlexLineMainProfile,
  calculateFlexLineMainSizes,
} from './engine';
import type { FlexAxes, FlexLineState, MeasuredFlexItem, PlacedFlexItem } from './layout-state';
import { crossMarginsOf, mainMarginsOf, physicalProposal, slotSizeOn } from './measurement';
import { placeFlexItems } from './placement';
import type { FlexBox, FlexGroup } from './resolve';
import { resolveFlexGroup } from './resolve';
import type { IRFlexLayoutItem } from './schema';
import { FlexLayoutDirection, FlexLayoutWrap } from './schema';
import type { FlexLayoutArtifact, IRFlexLayout } from './schema';

/** 计算水平主轴 Flex 容器对外暴露的首末基线引导；垂直主轴或空容器返回 `undefined` */
const buildOutgoingAlignmentGuides = (
  axes: FlexAxes,
  lineStates: ReadonlyArray<FlexLineState>,
  physicalLines: ReadonlyArray<FlexLineState> | undefined,
  placedBySource: ReadonlyArray<PlacedFlexItem<ItemGeometry>>,
): Array<LayoutAlignmentGuide> | undefined => {
  if (axes.main !== 'x' || lineStates.length === 0) return undefined;

  let first: FlexLineState;
  let last: FlexLineState;
  if (physicalLines !== undefined) {
    first = physicalLines[0];
    last = physicalLines[physicalLines.length - 1];
  } else {
    first = lineStates[0];
    last = lineStates[0];
    for (let index = 1; index < lineStates.length; index += 1) {
      const line = lineStates[index];
      if (line.crossStart < first.crossStart) first = line;
      if (line.crossStart >= last.crossStart) last = line;
    }
  }

  const lineGuide = (name: BuiltinLayoutAlignmentGuideName, line: FlexLineState): number => {
    const indexes =
      name === BuiltinLayoutAlignmentGuideName.FirstBaseline ? line.itemIndexes : [...line.itemIndexes].reverse();
    return calculateOutgoingPlacedGuide(
      indexes.map(index => placedBySource[index]),
      name,
      'flex',
    );
  };

  return [
    {
      name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
      dimension: LayoutAlignmentGuideDimension.Y,
      position: lineGuide(BuiltinLayoutAlignmentGuideName.FirstBaseline, first),
    },
    {
      name: BuiltinLayoutAlignmentGuideName.LastBaseline,
      dimension: LayoutAlignmentGuideDimension.Y,
      position: lineGuide(BuiltinLayoutAlignmentGuideName.LastBaseline, last),
    },
  ];
};

const itemSizeKey = createCompositeContextKey<number>('flex.itemSize');
const itemKeys = createCompositeContextKey<ReadonlyArray<CompositeContextKey<number>>>('flex.itemKeys');
const basesKey = createCompositeContextKey<Array<MeasuredFlexItem>>('flex.bases');
const linesKey = createCompositeContextKey<ReturnType<typeof formFlexLines>>('flex.lines');
const mainSlotsKey =
  createCompositeContextKey<Array<Pick<FlexLineState, 'itemIndexes' | 'mainSlots' | 'mainRemaining'>>>('flex.slots');

/** Definition 和独立数值分组仅在输入查询及最终交付处区分，分配逻辑相同 */
const calculateFlexAllocation = <TResult extends ItemGeometry>(node: FlexGroup, context: GroupDemand<TResult>) => {
  const knownContribution = tryCalculateKnownLayoutContribution(context, node.size);
  if (knownContribution !== undefined) return knownContribution;

  // 2. 映射主轴/交叉轴上下文，测量子项主轴基准并裁决主轴分配尺寸
  const axes: FlexAxes =
    node.direction === FlexLayoutDirection.Row || node.direction === FlexLayoutDirection.RowReverse
      ? { main: 'x', cross: 'y' }
      : { main: 'y', cross: 'x' };
  const padding = node.padding;
  const mainProposal = context.proposal[axes.main];
  const crossProposal = context.proposal[axes.cross];
  const finiteCrossLimit = finiteAxisContentLimitOf(node.size, axes.cross, crossProposal, padding);
  const crossPolicy = node.size[axes.cross];
  const definiteCrossSize =
    finiteCrossLimit !== undefined &&
    (crossPolicy.kind === LayoutAxisSizeKind.Fixed ||
      crossPolicy.kind === LayoutAxisSizeKind.Fill ||
      crossProposal.kind === LayoutAxisProposalKind.Exact ||
      (crossProposal.kind === LayoutAxisProposalKind.Range && crossProposal.max === crossProposal.min))
      ? finiteCrossLimit
      : undefined;

  const onlyMainMinimumContribution =
    context.evaluation.kind === 'contribution' &&
    context.evaluation.axis === axes.main &&
    mainProposal.kind === LayoutAxisProposalKind.Intrinsic &&
    mainProposal.mode === LayoutIntrinsicMode.Minimum;

  // 直接位置先分桶，避免同一事实键下逐项扫描所有兄弟，单项与无需测量的组不建索引
  let keys: ReadonlyArray<CompositeContextKey<number>> | undefined;
  const sizeKey = (index: number) => {
    if (node.children.length === 1) return itemSizeKey;
    keys ??= context.fact(itemKeys, [node.children.length], () =>
      node.children.map(() => createCompositeContextKey<number>('flex.itemSize')),
    );
    return keys[index];
  };
  const measured = context.fact(
    basesKey,
    [
      node.direction,
      finiteCrossLimit,
      definiteCrossSize,
      onlyMainMinimumContribution,
      node.alignItems,
      ...node.children.flatMap(i => [
        i.key,
        i.alignSelf,
        i.basis,
        i.min,
        i.max,
        i.grow,
        i.shrink,
        i.margin.left,
        i.margin.right,
        i.margin.top,
        i.margin.bottom,
      ]),
    ],
    () =>
      createKeyedLayoutItems(node.children).map((authored, sourceIndex): MeasuredFlexItem => {
        const crossMargins = crossMarginsOf(authored.margin, axes.cross);
        const alignment = authored.alignSelf ?? node.alignItems;
        const stretchedCrossSize =
          alignment === LayoutAlignment.Stretch && definiteCrossSize !== undefined
            ? Math.max(0, definiteCrossSize - crossMargins.start - crossMargins.end)
            : undefined;
        const crossBasis =
          stretchedCrossSize !== undefined
            ? exactAxisProposal(stretchedCrossSize)
            : finiteCrossLimit === undefined
              ? intrinsicAxisProposal(LayoutIntrinsicMode.Natural)
              : boundedAxisProposal(finiteCrossLimit);
        let flexBaseSlot = 0;
        if (authored.basis !== 'content') flexBaseSlot = authored.basis;
        else if (!onlyMainMinimumContribution) {
          const proposal = physicalProposal(axes.main, intrinsicAxisProposal(LayoutIntrinsicMode.Natural), crossBasis);
          flexBaseSlot = context.measure(sourceIndex, proposal, axes.main);
        }
        const childMinimum =
          authored.min ??
          // 保持每项先自然值、再下限的失败顺序，只复用交叉提案一致的下限
          context.fact(
            sizeKey(sourceIndex),
            [
              'minimum',
              authored.key,
              axes.main,
              stretchedCrossSize,
              stretchedCrossSize === undefined ? finiteCrossLimit : undefined,
            ],
            () =>
              context.measure(
                sourceIndex,
                physicalProposal(axes.main, intrinsicAxisProposal(LayoutIntrinsicMode.Minimum), crossBasis),
                axes.main,
              ),
          );
        const minimumMainSlot =
          authored.min ?? (authored.max !== undefined && childMinimum > authored.max ? authored.max : childMinimum);

        return { authored, sourceIndex, flexBaseSlot, minimumMainSlot };
      }),
  );

  const mainItems = measured.map(item => {
    const margins = mainMarginsOf(item.authored.margin, node.direction);
    return {
      key: item.authored.key,
      sourceIndex: item.sourceIndex,
      flexBaseSlot: item.flexBaseSlot,
      min: item.minimumMainSlot,
      ...(item.authored.max === undefined ? {} : { max: item.authored.max }),
      grow: item.authored.grow,
      shrink: item.authored.shrink,
      marginStart: margins.start,
      marginEnd: margins.end,
    };
  });
  const mainGap = axes.main === 'x' ? node.gap.column : node.gap.row;
  const crossGap = axes.cross === 'x' ? node.gap.column : node.gap.row;
  const mainPadding =
    axes.main === 'x' ? { start: padding.left, end: padding.right } : { start: padding.top, end: padding.bottom };
  const crossPadding =
    axes.cross === 'x' ? { start: padding.left, end: padding.right } : { start: padding.top, end: padding.bottom };

  const allIndexes = mainItems.map((_, index) => index);
  const unwrappedProfile = calculateFlexLineMainProfile(mainItems, allIndexes, mainGap);
  const mainMinimumContent =
    node.wrap === FlexLayoutWrap.NoWrap
      ? compensatedLayoutSum([mainPadding.start, unwrappedProfile.minimum, mainPadding.end])
      : compensatedLayoutSum([
          mainPadding.start,
          mainPadding.end,
          mainItems.length === 0
            ? 0
            : Math.max(...mainItems.map(item => compensatedLayoutSum([item.marginStart, item.min, item.marginEnd]))),
        ]);
  const mainNaturalContent = compensatedLayoutSum([mainPadding.start, unwrappedProfile.natural, mainPadding.end]);
  const mainAllocation = calculateLayoutAxisSize({
    axis: axes.main,
    policy: node.size[axes.main],
    proposal: mainProposal,
    minimumContribution: mainMinimumContent,
    naturalContribution: mainNaturalContent,
  }).allocationSize;

  const knownCrossAllocation = tryCalculateKnownLayoutAxisSize({
    axis: axes.cross,
    policy: crossPolicy,
    proposal: crossProposal,
  });

  if (context.evaluation.kind === 'contribution') {
    if (context.evaluation.axis === axes.main) {
      return singleAxisContribution(axes.main, mainAllocation);
    }
    if (knownCrossAllocation !== undefined) {
      return createLayoutContributionResult(
        context,
        axes.main === 'x' ? mainAllocation : knownCrossAllocation,
        axes.main === 'y' ? mainAllocation : knownCrossAllocation,
      );
    }
  }

  // 3. 按主轴内容区分行并分配主轴槽位，执行交叉轴测量与容器交叉轴尺寸裁决
  const preliminaryAllocation: BoundsRect =
    axes.main === 'x'
      ? { x: 0, y: 0, width: mainAllocation, height: 0 }
      : { x: 0, y: 0, width: 0, height: mainAllocation };
  const mainContent = rectAxis(contentRectOf(preliminaryAllocation, padding), axes.main);
  const mainSizePolicy = node.size[axes.main];
  const hasFiniteWrapSpace =
    mainSizePolicy.kind !== LayoutAxisSizeKind.Content ||
    mainProposal.kind === LayoutAxisProposalKind.Exact ||
    (mainProposal.kind === LayoutAxisProposalKind.Range && mainProposal.max !== undefined) ||
    (mainProposal.kind === LayoutAxisProposalKind.Intrinsic && mainProposal.mode === LayoutIntrinsicMode.Minimum) ||
    ('max' in mainSizePolicy && mainSizePolicy.max !== undefined);

  const lineIndexes = context.fact(
    linesKey,
    [measured, node.wrap, hasFiniteWrapSpace ? mainContent.size : undefined, mainGap],
    () =>
      formFlexLines(mainItems, {
        wrap: node.wrap,
        ...(hasFiniteWrapSpace ? { availableMainSize: mainContent.size } : {}),
        gap: mainGap,
      }),
  );
  const distributionByLine = context.fact(mainSlotsKey, [lineIndexes, measured, mainContent.size, mainGap], () =>
    lineIndexes.map(itemIndexes => {
      const items = itemIndexes.map(index => mainItems[index]);
      const distribution = calculateFlexLineMainSizes(items, mainContent.size, mainGap);
      return {
        itemIndexes,
        mainSlots: distribution.values,
        mainRemaining: distribution.remaining,
      };
    }),
  );
  // 交叉轴定位会修改行状态，不能将可写状态作为下一次求值的基线
  const lineStates: Array<FlexLineState> = distributionByLine.map(line => ({
    ...line,
    initialCrossSize: 0,
    finalCrossSize: 0,
    crossStart: 0,
  }));

  const mainSlotBySource: Array<number> = Array.from({ length: measured.length }, () => 0);
  lineStates.forEach(line =>
    line.itemIndexes.forEach((sourceIndex, index) => (mainSlotBySource[sourceIndex] = line.mainSlots[index])),
  );

  const crossProposalFor = (sourceIndex: number): LayoutProposal =>
    physicalProposal(
      axes.main,
      exactAxisProposal(mainSlotBySource[sourceIndex]),
      finiteCrossLimit === undefined
        ? intrinsicAxisProposal(LayoutIntrinsicMode.Natural)
        : boundedAxisProposal(finiteCrossLimit),
    );
  const hasBaselineItem = measured.some(item => {
    const alignment = item.authored.alignSelf ?? node.alignItems;
    return (
      alignment === LayoutAlignmentWithBaseline.FirstBaseline || alignment === LayoutAlignmentWithBaseline.LastBaseline
    );
  });
  const skipCrossMeasurement = lineStates.length <= 1 && knownCrossAllocation !== undefined && !hasBaselineItem;
  const isLayoutEvaluation = context.evaluation.kind === 'layout';

  const crossResults = skipCrossMeasurement
    ? measured.map(() => ({ size: 0, full: undefined }))
    : measured.map((item, sourceIndex) => {
        const alignment = item.authored.alignSelf ?? node.alignItems;
        const isBaseline =
          alignment === LayoutAlignmentWithBaseline.FirstBaseline ||
          alignment === LayoutAlignmentWithBaseline.LastBaseline;
        if (isBaseline || (isLayoutEvaluation && alignment !== LayoutAlignment.Stretch)) {
          const full = context.layout(item.sourceIndex, crossProposalFor(sourceIndex));
          return { size: slotSizeOn(full, axes.cross), full };
        }
        return {
          size: context.fact(
            sizeKey(sourceIndex),
            ['cross', axes.cross, item.authored.key, mainSlotBySource[sourceIndex], finiteCrossLimit],
            () => context.measure(item.sourceIndex, crossProposalFor(sourceIndex), axes.cross),
          ),
          full: undefined,
        };
      });

  if (!skipCrossMeasurement) {
    lineStates.forEach(line => {
      const metrics = calculateFlexLineCrossMetrics(
        line.itemIndexes.map(index => {
          const item = measured[index];
          const result = crossResults[index];
          const margins = crossMarginsOf(item.authored.margin, axes.cross);
          const alignment = item.authored.alignSelf ?? node.alignItems;
          return {
            slotSize: result.size,
            marginStart: margins.start,
            marginEnd: margins.end,
            alignment,
            firstBaselineOffset:
              result.full === undefined || alignment !== LayoutAlignmentWithBaseline.FirstBaseline
                ? undefined
                : structuralGuideOffsetOf(result.full, axes.cross, BuiltinLayoutAlignmentGuideName.FirstBaseline)
                    .offset,
            lastBaselineOffset:
              result.full === undefined || alignment !== LayoutAlignmentWithBaseline.LastBaseline
                ? undefined
                : structuralGuideOffsetOf(result.full, axes.cross, BuiltinLayoutAlignmentGuideName.LastBaseline).offset,
          };
        }),
      );
      line.initialCrossSize = metrics.size;
      line.finalCrossSize = metrics.size;
      line.firstTarget = metrics.firstTarget;
      line.lastTarget = metrics.lastTarget;
    });
  }

  const initialLineCrossTotal = skipCrossMeasurement
    ? 0
    : compensatedLayoutSum([
        ...lineStates.map(line => line.initialCrossSize),
        crossGap * Math.max(0, lineStates.length - 1),
      ]);
  const crossAllocation =
    knownCrossAllocation ??
    (() => {
      const crossContribution = compensatedLayoutSum([crossPadding.start, initialLineCrossTotal, crossPadding.end]);
      return calculateLayoutAxisSize({
        axis: axes.cross,
        policy: node.size[axes.cross],
        proposal: crossProposal,
        minimumContribution: crossContribution,
        naturalContribution: crossContribution,
      }).allocationSize;
    })();

  if (context.evaluation.kind === 'contribution')
    return createLayoutContributionResult(
      context,
      axes.main === 'x' ? mainAllocation : crossAllocation,
      axes.main === 'y' ? mainAllocation : crossAllocation,
    );

  // 4. 沿交叉轴排布各行，完成子项定位、重放、对外基线导出与产物装配
  const allocation: BoundsRect =
    axes.main === 'x'
      ? { x: 0, y: 0, width: mainAllocation, height: crossAllocation }
      : { x: 0, y: 0, width: crossAllocation, height: mainAllocation };
  const content = contentRectOf(allocation, padding);
  const crossContent = rectAxis(content, axes.cross);
  positionFlexLines(lineStates, {
    alignContent: node.alignContent,
    wrap: node.wrap,
    crossContent,
    crossGap,
    initialLineCrossTotal,
  });

  const placedBySource = placeFlexItems({
    context,
    node,
    measured,
    lineStates,
    axes,
    mainContent,
    mainGap,
    crossResults,
    crossProposalFor,
  });

  const alignmentGuides = buildOutgoingAlignmentGuides(axes, lineStates, undefined, placedBySource);
  return {
    measured,
    allocation,
    content,
    placedBySource,
    axes,
    lineStates,
    mainContent,
    crossContent,
    mainGap,
    crossGap,
    alignmentGuides,
  };
};

/** 仅求解数值分配，保留调用方拥有的最终选择 */
const calculateGroup = <TSelection>(
  context: LayoutGroupContext,
  box: FlexBox,
  items: ReadonlyArray<InputLayoutItem<IRFlexLayoutItem, TSelection>>,
  request: CompositeLayoutRequest,
): LayoutContribution | LayoutGroupResult<TSelection> => {
  const result = calculateFlexAllocation(
    resolveFlexGroup(box, items),
    createNumericDemand<IRFlexLayoutItem, TSelection>(context, items, request),
  );
  return 'contribution' in result ? result.contribution : buildLayoutGroupResult(result);
};

/**
 * 使用与 Flex 组件相同的求解器按需分配一组直接子项
 * @param context 当前实例的事实入口、分组键和显式输入
 * @param box Flex 容器盒模型及主轴、换行、间距与对齐配置
 * @param items 按来源排列的测量和布局操作
 * @param request 所求轴或完整布局
 * @returns 未投影的贡献或带调用方选择的逐项分配
 */
export const calculateFlexLayout = calculateGroup as LayoutGroupCalculator<FlexBox, IRFlexLayoutItem>;

/** Flex `prepare` 阶段产出的容器结构与直接子项句柄 */
export type FlexStructure = {
  node: FlexGroup;
  children: Array<CompositeChildHandle>;
};

/** Flex `layout` 选中后传给 `compose` 的布局求解结果 */
export type FlexLayoutOutput = {
  measured: Array<MeasuredFlexItem>;
  allocation: BoundsRect;
  content: BoundsRect;
  placedBySource: Array<PlacedFlexItem<SelectedItem>>;
  axes: FlexAxes;
  lineStates: Array<FlexLineState>;
  mainContent: LayoutAxisSpan;
  crossContent: LayoutAxisSpan;
  mainGap: number;
  crossGap: number;
  alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
};

/** 规范化 Flex 容器配置并声明稳定的直接子项句柄 */
export const prepareFlex = (source: IRFlexLayout, context: CompositeStructureContext): FlexStructure => ({
  node: resolveFlexGroup(source, source.children ?? []),
  children: declareItems(source.children ?? [], context),
});

/** 按父级请求求解 Flex 容器的单轴/双轴尺寸贡献或完整局部布局 */
export const layoutFlex = (
  { node, children }: FlexStructure,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): CompositeLayoutResult<FlexLayoutOutput> => {
  const result = calculateFlexAllocation(
    node,
    createDefinitionDemand({ context, children, proposal: request.proposal, evaluation: request }, 'Flex'),
  );
  if ('contribution' in result) return result;
  const items = buildLayoutGroupResult(result).items.map(
    ({ key, sourceIndex, slotBounds, allocationBounds, translation }) => ({
      key,
      sourceIndex,
      slotBounds,
      allocationBounds,
      translation,
    }),
  );
  return {
    kind: 'layout',
    layout: {
      allocationBounds: result.allocation,
      alignmentGuides: result.alignmentGuides,
      placements: itemPlacements(result.placedBySource),
      projection: context.createLayoutProjection(layoutItemPlacementsKey, items),
      outputInput: result,
    },
  };
};

/** 放置已选 Flex 子项并按需生成辅助线与布局产物 */
export const composeFlex = (
  { node }: FlexStructure,
  { outputInput: result }: CompositeLayout<FlexLayoutOutput>,
  context: CompositeOutputContext,
): CompositeOutput<FlexLayoutArtifact> => {
  const {
    measured,
    allocation,
    content,
    placedBySource,
    axes,
    lineStates,
    mainContent,
    crossContent,
    mainGap,
    crossGap,
  } = result;
  const outputChildren = placeItems(context, placedBySource);

  const guides = resolveLayoutGuides(context);
  const needsArtifact = context.shouldCaptureArtifacts || guides !== undefined;
  const physicalLines = needsArtifact
    ? lineStates.length <= 1
      ? lineStates
      : [...lineStates].sort((first, second) => first.crossStart - second.crossStart)
    : undefined;
  const artifact =
    needsArtifact && physicalLines !== undefined
      ? createFlexLayoutArtifact({
          placedBySource: visualItems(context, placedBySource),
          allocation,
          content,
          measured,
          axes,
          physicalLines,
          mainContent,
          crossContent,
          mainGap,
          crossGap,
        })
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
