import type {
  CompositeChildHandle,
  CompositeStructureContext,
  CompositeOutputContext,
  CompositeLayoutContext,
  CompositeLayout,
  CompositeLayoutResult,
  CompositeOutput,
} from '@retikz/core';
import { createCompositeContextKey } from '@retikz/core';
import type { CompositeLayoutRequest, LayoutContribution } from '@retikz/core';
import type { LayoutAlignmentGuide, LayoutProposal } from '@retikz/core';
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
  singleAxisContribution,
  tryCalculateKnownLayoutAxisSize,
  tryCalculateKnownLayoutContribution,
  calculateLayoutAxisSize,
  calculateOutgoingPlacedGuide,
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
import { createGridLayoutArtifact } from './artifact';
import { assignGridCells } from './cell-placement';
import type { MeasuredGridItem, PlacedGridItem } from './layout';
import { gridSpanRange, materializeGridTracks, positionGridTracks, calculateGridRowMetrics } from './layout';
import { itemAxisProposal, placeGridItems } from './placement';
import type { GridBox } from './resolve';
import type { GridGroup } from './resolve';
import { resolveGridGroup } from './resolve';
import type { IRGridLayoutItem } from './schema';
import type { GridLayoutArtifact, IRGridLayout } from './schema';

/** 测量网格列轨道内禀约束所需的上下文输入 */
type InputGridColumnMeasurement = Readonly<{
  /** 核心编译器传入的求值上下文 */
  context: GroupDemand;
  /** 已补齐默认值的规范化网格容器配置 */
  node: GridGroup;
  /** 已补齐隐式轨道的列轨道定义列表 */
  columns: ReadonlyArray<IRLayoutTrackSize>;
  /** 按作者顺序排列的已分配轨道子项列表 */
  measured: ReadonlyArray<MeasuredGridItem>;
  /** 容器内容区域的有限垂直高度上限 */
  finiteYLimit: number | undefined;
  /** 只在定宽后的列分配或固有宽度确实使用时查询自然宽度 */
  minimumOnly: boolean;
  minimumInputs: ReadonlyArray<unknown>;
}>;

/** 测量网格行轨道内禀与基线约束所需的上下文输入 */
type InputGridRowMeasurement = Readonly<{
  /** 核心编译器传入的求值上下文 */
  context: GroupDemand;
  /** 已补齐默认值的规范化网格容器配置 */
  node: GridGroup;
  /** 已补齐隐式轨道的行轨道定义列表 */
  rows: ReadonlyArray<IRLayoutTrackSize>;
  /** 按作者顺序排列的已分配轨道子项列表 */
  measured: ReadonlyArray<MeasuredGridItem>;
  /** 按物理行索引分组的单行跨度子项列表 */
  singleRowItems: ReadonlyArray<ReadonlyArray<MeasuredGridItem>>;
  /** 已定位的列轨道物理区间列表 */
  positionedColumns: ReadonlyArray<LayoutAxisSpan>;
  mode: LayoutIntrinsicMode;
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

/** ⚡只求下限时保留依赖自然尺寸的 minmax，若还需定位内容轨也可能按自然尺寸增长 */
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
  minimumInputs,
}: InputGridColumnMeasurement): Array<LayoutTrackConstraint> => {
  const xCrossProposal =
    finiteYLimit === undefined ? intrinsicAxisProposal(LayoutIntrinsicMode.Natural) : boundedAxisProposal(finiteYLimit);
  const columnItems = measured.filter(item =>
    columns.slice(item.columnStart, item.columnStart + item.columnSpan).some(track => track.kind !== 'fixed'),
  );
  const xMinimum = context.fact(columnMinimumKey, minimumInputs, () =>
    columnItems.map(item =>
      context.measure(
        item.sourceIndex,
        { x: intrinsicAxisProposal(LayoutIntrinsicMode.Minimum), y: xCrossProposal },
        'x',
      ),
    ),
  );
  const xNatural = minimumOnly
    ? xMinimum
    : columnItems.map(item =>
        context.measure(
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
  mode,
}: InputGridRowMeasurement): Array<GridRowSample> => {
  const rowItems = measured.filter(item =>
    rows.slice(item.rowStart, item.rowStart + item.rowSpan).some(track => track.kind !== 'fixed'),
  );
  const rowProposal = (item: MeasuredGridItem, rowMode: LayoutIntrinsicMode): LayoutProposal => {
    const column = gridSpanRange(positionedColumns, item.columnStart, item.columnSpan);
    const innerWidth = Math.max(0, column.size - item.authored.margin.left - item.authored.margin.right);
    return {
      x: itemAxisProposal(item.authored.justifySelf ?? node.justifyItems, innerWidth),
      y: intrinsicAxisProposal(rowMode),
    };
  };

  const baselineProbes = new Map<number, ItemGeometry>();
  const rowConstraints: Array<GridRowSample> = rowItems.map(item => {
    const proposal = rowProposal(item, mode);
    let height: number;
    if (item.rowSpan === 1 && isBaselineAlignment(item.authored.alignSelf ?? node.alignItems)) {
      const result = context.layout(item.sourceIndex, proposal);
      baselineProbes.set(item.sourceIndex, result);
      height = result.slotSize.height;
    } else height = context.measure(item.sourceIndex, proposal, 'y');
    return {
      start: item.rowStart,
      span: item.rowSpan,
      size: trackTargetOf(height, 'y', item.authored.margin, node.gap.row * (item.rowSpan - 1)),
    };
  });
  for (const [rowIndex, row] of rows.entries()) {
    if (row.kind === 'fixed') continue;
    const participants = singleRowItems[rowIndex].filter(item =>
      isBaselineAlignment(item.authored.alignSelf ?? node.alignItems),
    );
    if (!participants.length) continue;
    const { size } = calculateGridRowMetrics(
      participants.map(item => ({
        alignment: item.authored.alignSelf ?? node.alignItems,
        margin: item.authored.margin,
        result: baselineProbes.get(item.sourceIndex)!,
      })),
    );
    rowConstraints.push({ start: rowIndex, span: 1, size });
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
  placedBySource: ReadonlyArray<PlacedGridItem<ItemGeometry>>,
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

const emptyConstraints: ReadonlyArray<LayoutTrackConstraint> = [];

const cellsKey = createCompositeContextKey<ReturnType<typeof assignGridCells>>('grid.cells');

const columnMinimumKey = createCompositeContextKey<Array<number>>('grid.columnMinimum');

const columnsKey = createCompositeContextKey<Array<LayoutTrackConstraint>>('grid.columns');

const widthsKey = createCompositeContextKey<ReturnType<typeof positionGridTracks>>('grid.intervals');

type GridRowSample = Pick<LayoutTrackConstraint, 'start' | 'span'> & { size: number };

const rowsKey = createCompositeContextKey<Array<GridRowSample>>('grid.rows');

/** 轨道按实际广度取值比较，不依赖配置对象地址 */
const trackInputs = (track: IRLayoutTrackSize): Array<string | number> => {
  switch (track.kind) {
    case 'fixed':
      return [track.kind, track.value];
    case 'fraction':
      return [track.kind, track.factor];
    case 'content':
      return [track.kind, track.mode];
    case 'minmax':
      return [track.kind, ...trackInputs(track.min), ...trackInputs(track.max)];
  }
};

/** Definition 和独立数值分组仅在输入查询及最终交付处区分，分配逻辑相同 */
const calculateGridAllocation = <TResult extends ItemGeometry>(node: GridGroup, context: GroupDemand<TResult>) => {
  const knownContribution = tryCalculateKnownLayoutContribution(context, node.size);
  if (knownContribution !== undefined) return knownContribution;

  const padding = node.padding;
  const authoredItems = createEffectiveLayoutItems(node.children);
  const placements = context.fact(
    cellsKey,
    [
      node.columns.length,
      node.rows.length,
      node.autoFlow,
      node.overlap,
      ...authoredItems.flatMap(item => [item.key, item.column.start, item.column.span, item.row.start, item.row.span]),
    ],
    () =>
      assignGridCells(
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
      ),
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
  const minimumOnly =
    knownWidth !== undefined
      ? columns.every(track => track.kind === 'fraction' || track.kind === 'fixed')
      : needsOnlyMinimum(context.proposal.x, columns, needsColumns);
  const columnInputs = columns.flatMap(trackInputs);
  // 同一列跨度和高度限制下，切换到完整分配不必重读子项的最小宽度
  const minimumInputs = [placements, finiteYLimit, ...columnInputs];
  const columnConstraints = columns.every(track => track.kind === 'fixed')
    ? emptyConstraints
    : context.fact(
        columnsKey,
        [
          placements,
          finiteYLimit,
          minimumOnly,
          node.gap.column,
          ...columnInputs,
          ...authoredItems.flatMap(({ margin }) => [margin.left, margin.right]),
        ],
        () =>
          measureGridColumnConstraints({ context, node, columns, measured, finiteYLimit, minimumOnly, minimumInputs }),
      );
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
      return singleAxisContribution('x', width);
  }
  if (context.evaluation.kind === 'contribution' && knownHeight !== undefined)
    return createLayoutContributionResult(context, width, knownHeight);

  const preliminary = contentRectOf({ x: 0, y: 0, width, height: 0 }, padding);
  const positionedColumns = context.fact(
    widthsKey,
    [columnConstraints, preliminary.x, preliminary.width, node.justifyContent, node.gap.column, ...columnInputs],
    () => {
      const solvedColumns = calculateLayoutTracks(columns, columnConstraints, {
        gap: node.gap.column,
        availableSize: preliminary.width,
        distribution: node.justifyContent,
      });
      return positionGridTracks(preliminary.x, solvedColumns.sizes, solvedColumns.leading, solvedColumns.between);
    },
  );
  // 3. 测量行轨道与单行基线约束，求解容器高度与最终行区间
  const singleRowItems = rows.map((): Array<MeasuredGridItem> => []);
  for (const item of measured) {
    if (item.rowSpan === 1) singleRowItems[item.rowStart].push(item);
  }
  // 行只消耗每个跨度的可用宽度，不依赖列求解对象或列的绝对位置
  const rowConstraints = rows.every(track => track.kind === 'fixed')
    ? emptyConstraints
    : (() => {
        const rowInputs = [
          placements,
          ...measured.map(item => gridSpanRange(positionedColumns, item.columnStart, item.columnSpan).size),
          node.gap.row,
          node.alignItems,
          node.justifyItems,
          ...rows.flatMap(trackInputs),
          ...authoredItems.flatMap(({ margin, alignSelf, justifySelf }) => [
            margin.top,
            margin.bottom,
            margin.left,
            margin.right,
            alignSelf,
            justifySelf,
          ]),
        ];
        const profile = (mode: LayoutIntrinsicMode) =>
          context.fact(rowsKey, [mode, ...rowInputs], () =>
            measureGridRowConstraints({ mode, context, node, rows, measured, singleRowItems, positionedColumns }),
          );
        const minima = profile(LayoutIntrinsicMode.Minimum);
        const natural = needsOnlyMinimum(context.proposal.y, rows, context.evaluation.kind === 'layout')
          ? minima
          : profile(LayoutIntrinsicMode.Natural);
        return minima.map(({ start, span, size }, i) => ({
          start,
          span,
          minimum: size,
          natural: natural[i].size,
        }));
      })();
  let height = knownHeight;
  if (height === undefined) {
    // ⚡两种固有高度使用相同的列约束和行提案，最低轮廓已经由同批子项给出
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
      return singleAxisContribution('y', height);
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

  const alignmentGuides = buildOutgoingAlignmentGuides(positionedRows, singleRowItems, placedBySource);
  return { measured, allocation, content, placedBySource, positionedColumns, positionedRows, alignmentGuides };
};

/** 仅求解数值分配，保留调用方拥有的最终选择 */
const calculateGroup = <TSelection>(
  context: LayoutGroupContext,
  box: GridBox,
  items: ReadonlyArray<InputLayoutItem<IRGridLayoutItem, TSelection>>,
  request: CompositeLayoutRequest,
): LayoutContribution | LayoutGroupResult<TSelection> => {
  const result = calculateGridAllocation(
    resolveGridGroup(box, items),
    createNumericDemand<IRGridLayoutItem, TSelection>(context, items, request),
  );
  return 'contribution' in result ? result.contribution : buildLayoutGroupResult(result);
};

/**
 * 使用与 Grid 组件相同的求解器按需分配一组直接子项
 * @param context 当前实例的事实入口、分组键和显式输入
 * @param box 分组盒模型
 * @param items 按来源排列的测量和布局操作
 * @param request 所求轴或完整布局
 * @returns 未投影的贡献或带调用方选择的逐项分配
 */
export const calculateGridLayout = calculateGroup as LayoutGroupCalculator<GridBox, IRGridLayoutItem>;

/** Grid `prepare` 阶段产出的容器结构与直接子项句柄 */
export type GridStructure = {
  node: GridGroup;
  children: Array<CompositeChildHandle>;
};

/** Grid `layout` 选中后传给 `compose` 的布局求解结果 */
export type GridLayoutOutput = {
  measured: Array<MeasuredGridItem>;
  allocation: BoundsRect;
  content: BoundsRect;
  placedBySource: Array<PlacedGridItem<SelectedItem>>;
  positionedColumns: Array<LayoutAxisSpan>;
  positionedRows: Array<LayoutAxisSpan>;
  alignmentGuides: Array<LayoutAlignmentGuide> | undefined;
};

/** 规范化 Grid 容器配置并声明稳定的直接子项句柄 */
export const prepareGrid = (source: IRGridLayout, context: CompositeStructureContext): GridStructure => ({
  node: resolveGridGroup(source, source.children ?? []),
  children: declareItems(source.children ?? [], context),
});

/** 按父级请求求解 Grid 容器的单轴/双轴尺寸贡献或完整局部布局 */
export const layoutGrid = (
  { node, children }: GridStructure,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
): CompositeLayoutResult<GridLayoutOutput> => {
  const result = calculateGridAllocation(
    node,
    createDefinitionDemand({ context, children, proposal: request.proposal, evaluation: request }, 'Grid'),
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

/** 放置已选 Grid 子项并按需生成辅助线与布局产物 */
export const composeGrid = (
  { node }: GridStructure,
  { outputInput: result }: CompositeLayout<GridLayoutOutput>,
  context: CompositeOutputContext,
): CompositeOutput<GridLayoutArtifact> => {
  const { measured, allocation, content, placedBySource, positionedColumns, positionedRows } = result;
  const outputChildren = placeItems(context, placedBySource);
  const guides = resolveLayoutGuides(context);
  const artifact =
    context.shouldCaptureArtifacts || guides !== undefined
      ? createGridLayoutArtifact({
          placedBySource: visualItems(context, placedBySource),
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
    ...(guides === undefined ? {} : { guides }),
    ...(artifact === undefined ? {} : { artifact }),
  });
};
