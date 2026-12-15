import type { CompositeCompileContext, CompositeOutputChild } from '@retikz/core';
import type { IRFlexLayout, LayoutArtifactItemBase } from '@retikz/layout';
import { exactLayoutProposal, LayoutOverflow, requireLayoutProbe } from '@retikz/layout';
import type { BoundsRect, Position } from '@retikz/math';
import { mergeBoundsRects } from '@retikz/math';
import type { IRSurface } from '@retikz/standard/presentation';
import { compileSurfaceContent, resolveSurface } from '@retikz/standard/presentation';

import type { DiagramFoundationResolution } from '../../resolve';
import type { CompiledFlexSubtree, PrecompiledFoundationDrawing } from './flex';
import {
  compileFoundationFlex,
  DRAWING_PLACEHOLDER,
  foundationCompositionFailure,
  isFlexLayout,
  isScope,
} from './flex';
import { lowerDiagramFoundation } from './lower';

export type { PrecompiledFoundationDrawing } from './flex';

/** Diagram 外框中单个具名区域的布局与可见几何范围 */
type DiagramFoundationRegionGeometry = Readonly<{
  /** 区域在 Diagram 外框坐标系中的布局分配矩形 */
  allocationBounds: Readonly<BoundsRect>;
  /** 区域在 Diagram 外框坐标系中的可见几何矩形 */
  visualBounds: Readonly<BoundsRect>;
}>;

/** 单次 Diagram 外框装配产生的输出子节点、外框边界，以及开启产物收集时的各区域几何与绘图区偏移 */
export type DiagramFoundationComposition = Readonly<{
  /** 外框最终输出子节点列表；在 `contribution` 模式下为空 */
  children: ReadonlyArray<CompositeOutputChild>;
  /** 完整外框的布局分配边界 */
  allocationBounds: Readonly<BoundsRect>;
  /** 完整外框的可见几何边界；仅在 `context.shouldCaptureArtifacts` 开启时生成 */
  visualBounds?: Readonly<BoundsRect>;
  /** 将主绘图区局部坐标转换为外框坐标的平移量；仅在 `context.shouldCaptureArtifacts` 开启时生成 */
  drawingOffset?: Readonly<Position>;
  /** 实际参与排版的标题、说明、主绘图区与图例几何；仅在 `context.shouldCaptureArtifacts` 开启时生成 */
  regions?: Readonly<{
    /** 存在标题时的标题区域几何 */
    title?: DiagramFoundationRegionGeometry;
    /** 存在说明时的说明区域几何 */
    description?: DiagramFoundationRegionGeometry;
    /** 主绘图区的布局与可见几何 */
    drawing: DiagramFoundationRegionGeometry;
    /** 存在显式图例时的图例区域几何 */
    legend?: DiagramFoundationRegionGeometry;
  }>;
}>;

type FoundationRegionKey = 'title' | 'description' | 'drawing' | 'legend';

type FoundationPlacementState = {
  regions: Partial<Record<FoundationRegionKey, DiagramFoundationRegionGeometry>>;
  drawingOffset?: Readonly<Position>;
};

type FrameVisualBoundsInput = Readonly<{
  surface: IRSurface;
  allocationBounds: BoundsRect;
  contentVisualBounds: BoundsRect;
  contentOffset: Readonly<Position>;
  overflow: LayoutOverflow;
}>;

const translateRect = (rect: Readonly<BoundsRect>, offset: Readonly<Position>): BoundsRect => ({
  x: rect.x + offset[0],
  y: rect.y + offset[1],
  width: rect.width,
  height: rect.height,
});

const intersectRect = (left: Readonly<BoundsRect>, right: Readonly<BoundsRect>): BoundsRect | undefined => {
  const x = Math.max(left.x, right.x);
  const y = Math.max(left.y, right.y);
  const maxX = Math.min(left.x + left.width, right.x + right.width);
  const maxY = Math.min(left.y + left.height, right.y + right.height);
  return maxX < x || maxY < y ? undefined : { x, y, width: maxX - x, height: maxY - y };
};

/** 将容器局部坐标系下的布局项几何平移至 Diagram 外框坐标系 */
const translateFoundationRegion = (
  item: LayoutArtifactItemBase,
  containerOffset: Readonly<Position>,
): DiagramFoundationRegionGeometry => ({
  allocationBounds: translateRect(item.allocationBounds, containerOffset),
  visualBounds: translateRect(item.visualBounds, containerOffset),
});

/** 从单次 Flex 编译产出的布局产物递归提取标题、说明、绘图区与图例的外框区域几何 */
const collectFoundationRegionsFromTree = (
  flex: IRFlexLayout,
  tree: CompiledFlexSubtree,
  containerOffset: Readonly<Position>,
  resolution: DiagramFoundationResolution,
  state: FoundationPlacementState,
): void => {
  const items = tree.artifactItems;
  if (items === undefined) return foundationCompositionFailure('FlexLayout returned no placement artifact.');

  items.forEach(item => {
    const authoredItem = flex.children?.[item.sourceIndex];
    if (authoredItem === undefined) return foundationCompositionFailure('FlexLayout artifact has no authored child.');

    const childOffset: Position = [containerOffset[0] + item.translation.x, containerOffset[1] + item.translation.y];
    if (item.key === 'title' || item.key === 'description' || item.key === 'drawing' || item.key === 'legend') {
      state.regions[item.key] = translateFoundationRegion(item, containerOffset);
      if (item.key === 'drawing') state.drawingOffset = childOffset;
      return;
    }

    if (item.key === 'heading') {
      const title = resolution.presentation?.title;
      const description = resolution.presentation?.description;
      if (title === undefined || description === undefined) {
        const regionKey = title === undefined ? 'description' : 'title';
        state.regions[regionKey] = translateFoundationRegion(item, containerOffset);
        return;
      }

      const headingChild = isScope(authoredItem.child) ? authoredItem.child.children[0] : authoredItem.child;
      const nestedTree = tree.nestedBySourceIndex.get(item.sourceIndex);
      if (!isFlexLayout(headingChild) || nestedTree === undefined) {
        return foundationCompositionFailure('Heading with title and description did not lower to FlexLayout.');
      }

      collectFoundationRegionsFromTree(headingChild, nestedTree, childOffset, resolution, state);
      return;
    }

    if (item.key === 'main') {
      if (resolution.presentation?.legend === undefined) {
        state.regions.drawing = translateFoundationRegion(item, containerOffset);
        state.drawingOffset = childOffset;
        return;
      }

      const nestedTree = tree.nestedBySourceIndex.get(item.sourceIndex);
      if (!isFlexLayout(authoredItem.child) || nestedTree === undefined) {
        return foundationCompositionFailure('Drawing and Legend did not lower to FlexLayout.');
      }

      collectFoundationRegionsFromTree(authoredItem.child, nestedTree, childOffset, resolution, state);
    }
  });
};

/** 计算带背景/边框外框的视觉包围盒（仅探测空壳 Surface，避免重编绘图区） */
const resolveFrameVisualBounds = (context: CompositeCompileContext, input: FrameVisualBoundsInput): BoundsRect => {
  const { surface, allocationBounds, contentVisualBounds, contentOffset, overflow } = input;
  const translatedContent = translateRect(contentVisualBounds, contentOffset);
  const clippedContent =
    overflow === LayoutOverflow.Clip ? intersectRect(translatedContent, allocationBounds) : translatedContent;
  let merged: BoundsRect | undefined = clippedContent;

  if (surface.background !== undefined || surface.border !== undefined) {
    const chromeSurface: IRSurface = { ...surface, child: DRAWING_PLACEHOLDER };
    const chromeProbe = requireLayoutProbe(context, chromeSurface, exactLayoutProposal(allocationBounds));
    if (chromeProbe.visualBounds.width > 0 || chromeProbe.visualBounds.height > 0) {
      merged = mergeBoundsRects(merged, chromeProbe.visualBounds);
    }
  }

  return merged ?? allocationBounds;
};

/**
 * 装配 Diagram 外框与已编译主绘图区，在单次编译中返回外框输出子节点、分配边界及按需采集的各具名区域几何
 * @param resolution 已解析的 Diagram 外框与展示区配置
 * @param drawing 已完成单次编译的主绘图区输入
 * @param context 当前复合组件编译上下文
 * @returns 外框输出子节点、边界、绘图区平移量及各区域几何
 * @throws {RetikzDiagramError} 外框或 Flex 布局未能返回有效放置产物时抛出 `DIAGRAM_FOUNDATION_COMPOSITION_FAILED`
 */
export const composeDiagramFoundation = (
  resolution: DiagramFoundationResolution,
  drawing: PrecompiledFoundationDrawing,
  context: CompositeCompileContext,
): DiagramFoundationComposition => {
  const surface = lowerDiagramFoundation(resolution, DRAWING_PLACEHOLDER);
  const resolvedSurface = resolveSurface(surface);
  const isContribution = context.evaluation.kind === 'contribution';
  const shouldCaptureArtifacts = !isContribution && context.shouldCaptureArtifacts;

  if (shouldCaptureArtifacts && isFlexLayout(surface.child) && drawing.rawChild !== undefined) {
    const frameProbe = requireLayoutProbe(
      context,
      lowerDiagramFoundation(resolution, drawing.rawChild),
      context.proposal,
    );
    let contentAllocationBounds: BoundsRect = drawing.probe.allocationBounds;
    let flexTree: CompiledFlexSubtree | undefined;
    compileSurfaceContent(surface, context, (next, proposal) => {
      const compiled = compileFoundationFlex(surface.child as IRFlexLayout, proposal, next, drawing, true);
      flexTree = compiled;
      contentAllocationBounds = compiled.allocationBounds;
      return {
        bounds: compiled.allocationBounds,
        size: { width: compiled.allocationBounds.width, height: compiled.allocationBounds.height },
        children: [],
      };
    });
    const contentOffset: Position = [
      frameProbe.allocationBounds.x + resolvedSurface.padding.left - contentAllocationBounds.x,
      frameProbe.allocationBounds.y + resolvedSurface.padding.top - contentAllocationBounds.y,
    ];
    const state: FoundationPlacementState = { regions: {} };
    if (flexTree === undefined) return foundationCompositionFailure('FlexLayout did not compile.');
    collectFoundationRegionsFromTree(surface.child, flexTree, contentOffset, resolution, state);
    if (state.regions.drawing === undefined || state.drawingOffset === undefined) {
      return foundationCompositionFailure('Drawing placement is missing.');
    }

    return {
      children: [context.replay(frameProbe)],
      allocationBounds: frameProbe.allocationBounds,
      visualBounds: frameProbe.visualBounds,
      drawingOffset: state.drawingOffset,
      regions: {
        ...(state.regions.title === undefined ? {} : { title: state.regions.title }),
        ...(state.regions.description === undefined ? {} : { description: state.regions.description }),
        drawing: state.regions.drawing,
        ...(state.regions.legend === undefined ? {} : { legend: state.regions.legend }),
      },
    };
  }

  let contentAllocationBounds: BoundsRect = drawing.probe.allocationBounds;
  let contentVisualBounds: BoundsRect = drawing.probe.visualBounds;
  let flexTree: CompiledFlexSubtree | undefined;

  const surfaceResult = compileSurfaceContent(surface, context, (next, proposal) => {
    if (isFlexLayout(surface.child)) {
      const compiled = compileFoundationFlex(surface.child, proposal, next, drawing, shouldCaptureArtifacts);
      flexTree = compiled;
      contentAllocationBounds = compiled.allocationBounds;
      contentVisualBounds = compiled.visualBounds;
      return {
        bounds: compiled.allocationBounds,
        size: { width: compiled.allocationBounds.width, height: compiled.allocationBounds.height },
        children: isContribution ? [] : compiled.children,
      };
    }

    contentAllocationBounds = drawing.probe.allocationBounds;
    contentVisualBounds = drawing.probe.visualBounds;
    return {
      bounds: drawing.probe.allocationBounds,
      size: drawing.probe.slotSize,
      children: isContribution
        ? []
        : [drawing.replayOutput === undefined ? next.replay(drawing.probe) : drawing.replayOutput(next)],
    };
  });

  const allocationBounds = surfaceResult.allocationBounds ?? { x: 0, y: 0, width: 0, height: 0 };
  if (isContribution) {
    return { children: [], allocationBounds };
  }

  if (!shouldCaptureArtifacts) {
    return {
      children: surfaceResult.children,
      allocationBounds,
    };
  }

  const contentOffset: Position = [
    allocationBounds.x + resolvedSurface.padding.left - contentAllocationBounds.x,
    allocationBounds.y + resolvedSurface.padding.top - contentAllocationBounds.y,
  ];
  const state: FoundationPlacementState = { regions: {} };

  if (isFlexLayout(surface.child)) {
    if (flexTree === undefined) return foundationCompositionFailure('FlexLayout did not compile.');
    collectFoundationRegionsFromTree(surface.child, flexTree, contentOffset, resolution, state);
  } else {
    state.regions.drawing = {
      allocationBounds: translateRect(drawing.probe.allocationBounds, contentOffset),
      visualBounds: translateRect(drawing.probe.visualBounds, contentOffset),
    };
    state.drawingOffset = contentOffset;
  }

  if (state.regions.drawing === undefined || state.drawingOffset === undefined) {
    return foundationCompositionFailure('Drawing placement is missing.');
  }

  const visualBounds = resolveFrameVisualBounds(context, {
    surface,
    allocationBounds,
    contentVisualBounds,
    contentOffset,
    overflow: resolvedSurface.overflow,
  });

  return {
    children: surfaceResult.children,
    allocationBounds,
    visualBounds,
    drawingOffset: state.drawingOffset,
    regions: {
      ...(state.regions.title === undefined ? {} : { title: state.regions.title }),
      ...(state.regions.description === undefined ? {} : { description: state.regions.description }),
      drawing: state.regions.drawing,
      ...(state.regions.legend === undefined ? {} : { legend: state.regions.legend }),
    },
  };
};
