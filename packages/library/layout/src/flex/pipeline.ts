import type {
  CompositeCompileContext,
  CompositeCompileResult,
  CompositeContributionResult,
  LayoutAlignmentGuide,
  LayoutProposal,
} from '@retikz/core';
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
  LayoutAxisSizeKind,
  boundedAxisProposal,
  compensatedLayoutSum,
  contentRectOf,
  createEffectiveLayoutItems,
  createLayoutContributionResult,
  exactAxisProposal,
  finalizeLayoutResult,
  finiteAxisContentLimitOf,
  intrinsicAxisProposal,
  measureLayoutAxis,
  requireAxisMeasurement,
  singleAxisContribution,
  rectAxis,
  replayPlacedChildren,
  requireSourceChildProbe,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
  calculateLayoutAxisSize,
  calculateOutgoingPlacedGuide,
  structuralGuideOffsetOf,
} from '../_layout';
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
import { resolveFlexLayout } from './resolve';
import { FlexLayoutDirection, FlexLayoutWrap } from './schema';
import type { FlexLayoutArtifact, IRFlexLayout } from './schema';

/** 计算水平主轴 Flex 容器对外暴露的首末基线引导；垂直主轴或空容器返回 `undefined` */
const buildOutgoingAlignmentGuides = (
  axes: FlexAxes,
  lineStates: ReadonlyArray<FlexLineState>,
  physicalLines: ReadonlyArray<FlexLineState> | undefined,
  placedBySource: ReadonlyArray<PlacedFlexItem>,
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

/**
 * 编译 Flex 布局容器，依次完成子项测量、换行分行、主轴与交叉轴尺寸求解、子项定位及结果重放
 * @param sourceLayout 待编译的 Flex 布局源 IR 配置
 * @param context 处于完整布局求值模式下的复合组件编译上下文
 * @returns 包含裁剪作用域、容器分配边界、水平行对外基线及 `FlexLayoutArtifact` 的完整编译结果
 */
export function compileFlexLayout(
  sourceLayout: IRFlexLayout,
  context: CompositeCompileContext & { evaluation: Readonly<{ kind: 'layout' }> },
): CompositeCompileResult<FlexLayoutArtifact>;
/**
 * 按当前编译上下文的求值模式编译 Flex 布局，返回完整布局结果或指定坐标轴的尺寸贡献
 * @param sourceLayout 待编译的 Flex 布局源 IR 配置
 * @param context 复合组件编译上下文，决定执行完整布局还是单轴尺寸贡献查询
 * @returns 完整布局模式返回 `CompositeCompileResult<FlexLayoutArtifact>`，贡献查询模式返回对应坐标轴的尺寸贡献
 */
export function compileFlexLayout(
  sourceLayout: IRFlexLayout,
  context: CompositeCompileContext,
): CompositeCompileResult<FlexLayoutArtifact> | CompositeContributionResult;
export function compileFlexLayout(
  sourceLayout: IRFlexLayout,
  context: CompositeCompileContext,
): CompositeCompileResult<FlexLayoutArtifact> | CompositeContributionResult {
  // 1. 规范化配置，并在尺寸不依赖子内容时直接返回已知贡献
  const node = resolveFlexLayout(sourceLayout);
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

  const measured = createEffectiveLayoutItems(node.children).map((authored, sourceIndex): MeasuredFlexItem => {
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
    // ⚡同项先求必需的内容基准；自然结果已带下限时，不再进入子树。
    let flexBaseSlot = 0;
    let automaticMinimum: number | undefined;
    if (authored.basis !== 'content') flexBaseSlot = authored.basis;
    else if (!onlyMainMinimumContribution) {
      const natural = requireAxisMeasurement(
        context,
        sourceIndex,
        physicalProposal(axes.main, intrinsicAxisProposal(LayoutIntrinsicMode.Natural), crossBasis),
        axes.main,
      );
      flexBaseSlot = natural.result.axis === 'x' ? natural.result.width : natural.result.height;
      automaticMinimum = natural.intrinsicMinimum;
    }
    const childMinimum =
      authored.min ??
      automaticMinimum ??
      measureLayoutAxis(
        context,
        sourceIndex,
        physicalProposal(axes.main, intrinsicAxisProposal(LayoutIntrinsicMode.Minimum), crossBasis),
        axes.main,
      );
    const minimumMainSlot =
      authored.min ?? (authored.max !== undefined && childMinimum > authored.max ? authored.max : childMinimum);

    return { authored, sourceIndex, flexBaseSlot, minimumMainSlot };
  });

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
      return singleAxisContribution(axes.main, mainAllocation, mainMinimumContent, node.size[axes.main], mainProposal);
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

  const lineIndexes = formFlexLines(mainItems, {
    wrap: node.wrap,
    ...(hasFiniteWrapSpace ? { availableMainSize: mainContent.size } : {}),
    gap: mainGap,
  });
  const lineStates: Array<FlexLineState> = lineIndexes.map(itemIndexes => {
    const items = itemIndexes.map(index => mainItems[index]);
    const distribution = calculateFlexLineMainSizes(items, mainContent.size, mainGap);
    return {
      itemIndexes,
      mainSlots: distribution.values,
      mainRemaining: distribution.remaining,
      initialCrossSize: 0,
      finalCrossSize: 0,
      crossStart: 0,
    };
  });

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
          const full = requireSourceChildProbe(context, item.sourceIndex, crossProposalFor(sourceIndex));
          return { size: slotSizeOn(full, axes.cross), full };
        }
        return {
          size: measureLayoutAxis(context, item.sourceIndex, crossProposalFor(sourceIndex), axes.cross),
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
  const outputChildren = replayPlacedChildren(context, placedBySource);

  const guides = resolveLayoutGuides(context);
  const needsArtifact = context.shouldCaptureArtifacts || guides !== undefined;
  const physicalLines = needsArtifact
    ? lineStates.length <= 1
      ? lineStates
      : [...lineStates].sort((first, second) => first.crossStart - second.crossStart)
    : undefined;
  const alignmentGuides = buildOutgoingAlignmentGuides(axes, lineStates, physicalLines, placedBySource);
  const artifact =
    needsArtifact && physicalLines !== undefined
      ? createFlexLayoutArtifact({
          placedBySource,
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
    ...(alignmentGuides === undefined ? {} : { alignmentGuides }),
    ...(guides === undefined ? {} : { guides }),
    ...(artifact === undefined ? {} : { artifact }),
  });
}
