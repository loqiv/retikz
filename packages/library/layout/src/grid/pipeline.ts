import type {
  CompositeCompileContext,
  CompositeCompileResult,
  CompositeContributionResult,
  LayoutAlignmentGuide,
  LayoutChildResult,
  LayoutProposal,
} from '@retikz/core';
import { BuiltinLayoutAlignmentGuideName, LayoutAlignmentGuideDimension, LayoutIntrinsicMode } from '@retikz/core';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import { resolveLayoutGuides } from '../_guides';
import type { IRLayoutTrackSize, LayoutAxisSpan, LayoutTrackConstraint } from '../_layout';
import {
  LayoutAlignmentWithBaseline,
  boundedAxisProposal,
  calculateLayoutTracks,
  calculateLayoutTrackProfiles,
  compensatedLayoutSum,
  contentRectOf,
  createEffectiveLayoutItems,
  createLayoutContributionResult,
  finalizeLayoutResult,
  finiteAxisContentLimitOf,
  intrinsicAxisProposal,
  measureLayoutAxis,
  singleAxisContribution,
  replayPlacedChildren,
  requireSourceChildProbe,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
  calculateLayoutAxisSize,
  calculateOutgoingPlacedGuide,
} from '../_layout';
import { createGridLayoutArtifact } from './artifact';
import { assignGridCells } from './cell-placement';
import type { MeasuredGridItem, PlacedGridItem } from './layout';
import { gridSpanRange, materializeGridTracks, positionGridTracks, calculateGridRowMetrics } from './layout';
import { itemAxisProposal, placeGridItems } from './placement';
import type { CanonicalGridLayout } from './resolve';
import { resolveGridLayout } from './resolve';
import type { GridLayoutArtifact, IRGridLayout } from './schema';

/** 测量网格列轨道内禀约束所需的上下文输入 */
type InputGridColumnMeasurement = Readonly<{
  /** 核心编译器传入的求值上下文 */
  context: CompositeCompileContext;
  /** 已补齐默认值的规范化网格容器配置 */
  node: CanonicalGridLayout;
  /** 已补齐隐式轨道的列轨道定义列表 */
  columns: ReadonlyArray<IRLayoutTrackSize>;
  /** 按作者顺序排列的已分配轨道子项列表 */
  measured: ReadonlyArray<MeasuredGridItem>;
  /** 容器内容区域的有限垂直高度上限 */
  finiteYLimit: number | undefined;
  /** 只在定宽后的列分配或固有宽度确实使用时查询自然宽度 */
  minimumOnly: boolean;
}>;

/** 测量网格行轨道内禀与基线约束所需的上下文输入 */
type InputGridRowMeasurement = Readonly<{
  /** 核心编译器传入的求值上下文 */
  context: CompositeCompileContext;
  /** 已补齐默认值的规范化网格容器配置 */
  node: CanonicalGridLayout;
  /** 已补齐隐式轨道的行轨道定义列表 */
  rows: ReadonlyArray<IRLayoutTrackSize>;
  /** 按作者顺序排列的已分配轨道子项列表 */
  measured: ReadonlyArray<MeasuredGridItem>;
  /** 按物理行索引分组的单行跨度子项列表 */
  singleRowItems: ReadonlyArray<ReadonlyArray<MeasuredGridItem>>;
  /** 已定位的列轨道物理区间列表 */
  positionedColumns: ReadonlyArray<LayoutAxisSpan>;
}>;

/**
 * 计算单轴上所有轨道尺寸、相邻固定间距与容器两侧内边距的稳定总和
 * @param contributions 各条轨道的尺寸贡献列表
 * @param gap 相邻轨道之间的固定间距
 * @param paddingStart 轴起始侧的容器内边距
 * @param paddingEnd 轴结束侧的容器内边距
 * @returns 包含内边距与固定间距的单轴总贡献尺寸
 */
const totalAxisContribution = (
  contributions: ReadonlyArray<number>,
  gap: number,
  paddingStart: number,
  paddingEnd: number,
): number =>
  compensatedLayoutSum([paddingStart, paddingEnd, ...contributions, gap * Math.max(0, contributions.length - 1)]);

/**
 * 将子项槽位尺寸与外边距换算为所跨轨道需要共同承担的目标尺寸
 * @description 跨越多条轨道时，跨度内部的固定轨道间距已自然提供部分空间，因此从目标尺寸中扣除并下限截断为 0
 * @param slot 子项测量得到的槽位尺寸
 * @param axis 当前计算的坐标轴方向
 * @param margin 子项四边外边距
 * @param internalGap 所跨轨道之间的固定间距总和
 * @returns 分配给对应轨道区间的非负目标尺寸
 */
const trackTargetOf = (slot: number, axis: 'x' | 'y', margin: BoundsInsets, internalGap: number): number => {
  const marginSize = axis === 'x' ? margin.left + margin.right : margin.top + margin.bottom;
  return Math.max(0, compensatedLayoutSum([slot, marginSize, -internalGap]));
};

/** 判断垂直对齐策略是否属于首基线或末基线对齐 */
const isBaselineAlignment = (alignment: LayoutAlignmentWithBaseline): boolean =>
  alignment === LayoutAlignmentWithBaseline.FirstBaseline || alignment === LayoutAlignmentWithBaseline.LastBaseline;

/** ⚡只求下限时保留依赖自然尺寸的 minmax；若还需定位，内容轨也可能按自然尺寸增长。 */
const needsOnlyMinimum = (
  proposal: LayoutProposal['x'],
  tracks: ReadonlyArray<IRLayoutTrackSize>,
  needsPositions: boolean,
): boolean => {
  if (proposal.kind !== 'intrinsic' || proposal.mode !== LayoutIntrinsicMode.Minimum) return false;
  return tracks.every(track => {
    if (track.kind === 'fixed' || track.kind === 'fraction') return true;
    if (track.kind === 'content') return !needsPositions || track.mode === 'minimum';
    if (track.min.kind === 'content' && track.min.mode === 'natural') return false;
    return !needsPositions || track.max.kind !== 'content' || track.max.mode !== 'natural';
  });
};

/**
 * 测量跨非固定列轨道的子项在最小与自然模式下的水平贡献，构造列轨道约束列表
 * @param input 列轨道测量所需的上下文、容器配置、列定义与子项列表
 * @returns 传递给通用轨道求解器的列轨道约束数组
 */
const measureGridColumnConstraints = ({
  context,
  node,
  columns,
  measured,
  finiteYLimit,
  minimumOnly,
}: InputGridColumnMeasurement): Array<LayoutTrackConstraint> => {
  const xCrossProposal =
    finiteYLimit === undefined ? intrinsicAxisProposal(LayoutIntrinsicMode.Natural) : boundedAxisProposal(finiteYLimit);
  const columnItems = measured.filter(item =>
    columns.slice(item.columnStart, item.columnStart + item.columnSpan).some(track => track.kind !== 'fixed'),
  );
  const xMinimum = columnItems.map(item =>
    measureLayoutAxis(
      context,
      item.sourceIndex,
      { x: intrinsicAxisProposal(LayoutIntrinsicMode.Minimum), y: xCrossProposal },
      'x',
    ),
  );
  const xNatural = minimumOnly
    ? xMinimum
    : columnItems.map(item =>
        measureLayoutAxis(
          context,
          item.sourceIndex,
          { x: intrinsicAxisProposal(LayoutIntrinsicMode.Natural), y: xCrossProposal },
          'x',
        ),
      );

  return columnItems.map((item, index) => ({
    start: item.columnStart,
    span: item.columnSpan,
    minimum: trackTargetOf(xMinimum[index], 'x', item.authored.margin, node.gap.column * (item.columnSpan - 1)),
    natural: trackTargetOf(xNatural[index], 'x', item.authored.margin, node.gap.column * (item.columnSpan - 1)),
  }));
};

/**
 * 基于已定位列轨道测量子项垂直尺寸与单行基线伸展，构造行轨道约束列表
 * @param input 行轨道测量所需的上下文、容器配置、行定义、单行分组与列区间
 * @returns 传递给通用轨道求解器的行轨道约束数组
 */
const measureGridRowConstraints = ({
  context,
  node,
  rows,
  measured,
  singleRowItems,
  positionedColumns,
}: InputGridRowMeasurement): Array<LayoutTrackConstraint> => {
  const rowItems = measured.filter(item =>
    rows.slice(item.rowStart, item.rowStart + item.rowSpan).some(track => track.kind !== 'fixed'),
  );
  const rowProposal = (item: MeasuredGridItem, mode: LayoutIntrinsicMode): LayoutProposal => {
    const column = gridSpanRange(positionedColumns, item.columnStart, item.columnSpan);
    const innerWidth = Math.max(0, column.size - item.authored.margin.left - item.authored.margin.right);
    return {
      x: itemAxisProposal(item.authored.justifySelf ?? node.justifyItems, innerWidth),
      y: intrinsicAxisProposal(mode),
    };
  };

  const minimumOnly = needsOnlyMinimum(context.proposal.y, rows, context.evaluation.kind === 'layout');
  const baselineProbes = new Map<number, { minimum: LayoutChildResult; natural: LayoutChildResult }>();
  const rowConstraints: Array<LayoutTrackConstraint> = rowItems.map(item => {
    const align = item.authored.alignSelf ?? node.alignItems;
    let yMin: number;
    let yNat: number;
    if (item.rowSpan === 1 && isBaselineAlignment(align)) {
      const minimum = requireSourceChildProbe(
        context,
        item.sourceIndex,
        rowProposal(item, LayoutIntrinsicMode.Minimum),
      );
      const natural = minimumOnly
        ? minimum
        : requireSourceChildProbe(context, item.sourceIndex, rowProposal(item, LayoutIntrinsicMode.Natural));
      baselineProbes.set(item.sourceIndex, { minimum, natural });
      yMin = minimum.slotSize.height;
      yNat = natural.slotSize.height;
    } else {
      yMin = measureLayoutAxis(context, item.sourceIndex, rowProposal(item, LayoutIntrinsicMode.Minimum), 'y');
      yNat = minimumOnly
        ? yMin
        : measureLayoutAxis(context, item.sourceIndex, rowProposal(item, LayoutIntrinsicMode.Natural), 'y');
    }

    return {
      start: item.rowStart,
      span: item.rowSpan,
      minimum: trackTargetOf(yMin, 'y', item.authored.margin, node.gap.row * (item.rowSpan - 1)),
      natural: trackTargetOf(yNat, 'y', item.authored.margin, node.gap.row * (item.rowSpan - 1)),
    };
  });

  for (const [rowIndex, row] of rows.entries()) {
    if (row.kind === 'fixed') continue;
    const participants = singleRowItems[rowIndex].filter(item =>
      isBaselineAlignment(item.authored.alignSelf ?? node.alignItems),
    );
    if (participants.length === 0) continue;

    const metrics = (mode: LayoutIntrinsicMode) =>
      calculateGridRowMetrics(
        participants.map(item => ({
          alignment: item.authored.alignSelf ?? node.alignItems,
          margin: item.authored.margin,
          result:
            baselineProbes.get(item.sourceIndex)?.[mode] ??
            requireSourceChildProbe(context, item.sourceIndex, rowProposal(item, mode)),
        })),
      );
    const minimum = metrics(LayoutIntrinsicMode.Minimum).size;
    rowConstraints.push({
      start: rowIndex,
      span: 1,
      minimum,
      natural: minimumOnly ? minimum : metrics(LayoutIntrinsicMode.Natural).size,
    });
  }

  return rowConstraints;
};

/**
 * 从包含单行子项的首末物理行中计算网格容器对外暴露的首末基线引导
 * @description 首基线按作者声明正序查找，末基线按作者声明逆序查找，优先采用子项真实基线，否则回退到稳定边界
 * @param positionedRows 已定位的行轨道物理区间列表
 * @param singleRowItems 按物理行索引分组的单行跨度子项列表
 * @param placedBySource 按作者顺序排列的已定位子项列表
 * @returns 对外发布的首末基线数组；无单行跨度子项时返回 `undefined`
 */
const buildOutgoingAlignmentGuides = (
  positionedRows: ReadonlyArray<LayoutAxisSpan>,
  singleRowItems: ReadonlyArray<ReadonlyArray<MeasuredGridItem>>,
  placedBySource: ReadonlyArray<PlacedGridItem>,
): Array<LayoutAlignmentGuide> | undefined => {
  let firstRowIndex = -1;
  let lastRowIndex = -1;
  for (let rowIndex = 0; rowIndex < positionedRows.length; rowIndex += 1) {
    if (singleRowItems[rowIndex].length === 0) continue;
    const start = positionedRows[rowIndex].start;
    if (firstRowIndex === -1 || start < positionedRows[firstRowIndex].start) firstRowIndex = rowIndex;
    if (lastRowIndex === -1 || start >= positionedRows[lastRowIndex].start) lastRowIndex = rowIndex;
  }
  if (firstRowIndex === -1) return undefined;

  const outgoingRowGuide = (name: BuiltinLayoutAlignmentGuideName, rowIndex: number): number => {
    const rowItems = singleRowItems[rowIndex];
    const traversal =
      name === BuiltinLayoutAlignmentGuideName.FirstBaseline
        ? rowItems.map(item => placedBySource[item.sourceIndex])
        : rowItems.map((_, index) => placedBySource[rowItems[rowItems.length - 1 - index].sourceIndex]);
    return calculateOutgoingPlacedGuide(traversal, name, 'grid');
  };

  return [
    {
      name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
      dimension: LayoutAlignmentGuideDimension.Y,
      position: outgoingRowGuide(BuiltinLayoutAlignmentGuideName.FirstBaseline, firstRowIndex),
    },
    {
      name: BuiltinLayoutAlignmentGuideName.LastBaseline,
      dimension: LayoutAlignmentGuideDimension.Y,
      position: outgoingRowGuide(BuiltinLayoutAlignmentGuideName.LastBaseline, lastRowIndex),
    },
  ];
};

/**
 * 编译网格布局节点并生成完整的布局结果与编译产物
 * @description 依次完成配置解析、单元格放置求解、列轨道与行轨道尺寸求解、子项基线与位置对齐、子项回放以及布局产物组装
 * @param sourceLayout 网格布局的声明式输入节点
 * @param context 核心编译器传入的完整布局求值上下文
 * @returns 包含布局作用域子节点、容器分配边界、对外基线引导与网格布局产物的完整编译结果
 * @throws 当子项显式放置发生禁止的重叠冲突或轨道范围超出单轴上限时抛出 `RetikzLayoutError`
 */
export function compileGridLayout(
  sourceLayout: IRGridLayout,
  context: CompositeCompileContext & { evaluation: Readonly<{ kind: 'layout' }> },
): CompositeCompileResult<GridLayoutArtifact>;
/**
 * 按求值上下文需求编译网格布局，返回完整布局结果或指定坐标轴的尺寸贡献
 * @description 当上下文仅请求单轴或双轴尺寸贡献时，会在计算出对应轴尺寸后提前返回，跳过最终子项回放与产物生成
 * @param sourceLayout 网格布局的声明式输入节点
 * @param context 核心编译器传入的布局或尺寸贡献求值上下文
 * @returns 完整布局编译结果或对应坐标轴的尺寸贡献结果
 * @throws 当子项显式放置发生禁止的重叠冲突或轨道范围超出单轴上限时抛出 `RetikzLayoutError`
 */
export function compileGridLayout(
  sourceLayout: IRGridLayout,
  context: CompositeCompileContext,
): CompositeCompileResult<GridLayoutArtifact> | CompositeContributionResult;
export function compileGridLayout(
  sourceLayout: IRGridLayout,
  context: CompositeCompileContext,
): CompositeCompileResult<GridLayoutArtifact> | CompositeContributionResult {
  // 1. 规范化配置，并在尺寸不依赖子内容时早退；否则完成单元格占位与轨道物化
  const node = resolveGridLayout(sourceLayout);
  const knownContribution = tryCalculateKnownLayoutContribution(context, node.size);
  if (knownContribution !== undefined) return knownContribution;

  const padding = node.padding;
  const authoredItems = createEffectiveLayoutItems(node.children);
  const placements = assignGridCells(
    authoredItems.map((item, sourceIndex) => ({
      key: item.key,
      sourceIndex,
      column: item.column,
      row: item.row,
    })),
    {
      explicitColumns: node.columns.length,
      explicitRows: node.rows.length,
      autoFlow: node.autoFlow,
      overlap: node.overlap,
    },
  );
  const columns = materializeGridTracks(node.columns, node.implicitColumn, placements.columnCount);
  const rows = materializeGridTracks(node.rows, node.implicitRow, placements.rowCount);
  const measured: Array<MeasuredGridItem> = authoredItems.map((authored, sourceIndex) => {
    const placement = placements.items[sourceIndex];
    return {
      authored,
      sourceIndex,
      columnStart: placement.columnStart,
      columnSpan: placement.columnSpan,
      rowStart: placement.rowStart,
      rowSpan: placement.rowSpan,
    };
  });

  // 2. 测量列轨道约束，求解容器宽度与最终列区间
  const finiteYLimit = finiteAxisContentLimitOf(node.size, 'y', context.proposal.y, padding);
  const knownWidth = tryCalculateKnownLayoutAxisSize({ axis: 'x', policy: node.size.x, proposal: context.proposal.x });
  const knownHeight = tryCalculateKnownLayoutAxisSize({ axis: 'y', policy: node.size.y, proposal: context.proposal.y });
  const needsColumns =
    context.evaluation.kind === 'layout' || (context.evaluation.axis !== 'x' && knownHeight === undefined);
  const columnConstraints = measureGridColumnConstraints({
    context,
    node,
    columns,
    measured,
    finiteYLimit,
    minimumOnly:
      knownWidth !== undefined
        ? columns.every(track => track.kind === 'fraction' || track.kind === 'fixed')
        : needsOnlyMinimum(context.proposal.x, columns, needsColumns),
  });
  let width = knownWidth;
  if (width === undefined) {
    const profiles = calculateLayoutTrackProfiles(columns, columnConstraints, false);
    const minimumContribution = totalAxisContribution(profiles.minimum, node.gap.column, padding.left, padding.right);
    width = calculateLayoutAxisSize({
      axis: 'x',
      policy: node.size.x,
      proposal: context.proposal.x,
      minimumContribution,
      naturalContribution: totalAxisContribution(profiles.natural, node.gap.column, padding.left, padding.right),
    }).allocationSize;
    if (context.evaluation.kind === 'contribution' && context.evaluation.axis === 'x')
      return singleAxisContribution('x', width, minimumContribution, node.size.x, context.proposal.x);
  }
  if (context.evaluation.kind === 'contribution' && knownHeight !== undefined)
    return createLayoutContributionResult(context, width, knownHeight);

  const preliminary = contentRectOf({ x: 0, y: 0, width, height: 0 }, padding);
  const solvedColumns = calculateLayoutTracks(columns, columnConstraints, {
    gap: node.gap.column,
    availableSize: preliminary.width,
    distribution: node.justifyContent,
  });
  const positionedColumns = positionGridTracks(
    preliminary.x,
    solvedColumns.sizes,
    solvedColumns.leading,
    solvedColumns.between,
  );

  // 3. 测量行轨道与单行基线约束，求解容器高度与最终行区间
  const singleRowItems = rows.map((): Array<MeasuredGridItem> => []);
  for (const item of measured) {
    if (item.rowSpan === 1) singleRowItems[item.rowStart].push(item);
  }
  const rowConstraints = measureGridRowConstraints({
    context,
    node,
    rows,
    measured,
    singleRowItems,
    positionedColumns,
  });
  let height = knownHeight;
  if (height === undefined) {
    // ⚡两种固有高度使用相同的列约束和行提案，最低轮廓已经由同批子项给出。
    const profiles = calculateLayoutTrackProfiles(rows, rowConstraints, false);
    const minimumContribution = totalAxisContribution(profiles.minimum, node.gap.row, padding.top, padding.bottom);
    height = calculateLayoutAxisSize({
      axis: 'y',
      policy: node.size.y,
      proposal: context.proposal.y,
      minimumContribution,
      naturalContribution: totalAxisContribution(profiles.natural, node.gap.row, padding.top, padding.bottom),
    }).allocationSize;
    if (context.evaluation.kind === 'contribution' && context.evaluation.axis === 'y')
      return singleAxisContribution('y', height, minimumContribution, node.size.y, context.proposal.y);
  }

  if (context.evaluation.kind === 'contribution') return createLayoutContributionResult(context, width, height);

  const allocation: BoundsRect = { x: 0, y: 0, width, height };
  const content = contentRectOf(allocation, padding);
  const solvedRows = calculateLayoutTracks(rows, rowConstraints, {
    gap: node.gap.row,
    availableSize: content.height,
    distribution: node.alignContent,
  });
  const positionedRows = positionGridTracks(content.y, solvedRows.sizes, solvedRows.leading, solvedRows.between);

  // 4. 完成子项最终定位、重放、对外基线导出与产物装配
  const placedBySource = placeGridItems({
    context,
    node,
    measured,
    singleRowItems,
    positionedColumns,
    positionedRows,
  });
  const outputChildren = replayPlacedChildren(context, placedBySource);
  const alignmentGuides = buildOutgoingAlignmentGuides(positionedRows, singleRowItems, placedBySource);
  const guides = resolveLayoutGuides(context);
  const artifact =
    context.shouldCaptureArtifacts || guides !== undefined
      ? createGridLayoutArtifact({
          placedBySource,
          allocation,
          content,
          node,
          measured,
          positionedRows,
          positionedColumns,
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
