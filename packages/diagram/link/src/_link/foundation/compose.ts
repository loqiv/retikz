import type {
  CompositeLayoutContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeOutputChild,
  CompositeOutputContext,
  LayoutChildHandle,
  IRScope,
} from '@retikz/core';
import type { BoundsRect, Position } from '@retikz/math';
import { mergeBoundsRects } from '@retikz/math';
import { calculateSurfaceContentProposal, layoutSurfaceFrame } from '@retikz/standard/presentation';
import type { SurfaceFrame } from '@retikz/standard/presentation';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import { layoutFoundationRegions, selectDiagramPart } from './flex';
import type { FoundationRegion, FoundationRegionKey } from './flex';
import { lowerLinkFoundation } from './lower';
import type { CanonicalLinkFoundation } from './resolve';

/** Diagram 外框中单个具名区域的布局与可见几何范围 */
type LinkFoundationRegionGeometry = Readonly<{
  /** 区域在 Diagram 外框坐标系中的布局分配矩形 */
  allocationBounds: Readonly<BoundsRect>;
  /** 区域在 Diagram 外框坐标系中的可见几何矩形 */
  visualBounds: Readonly<BoundsRect>;
}>;

/** 单次 Diagram 外框装配产生的输出子节点、外框边界，以及开启产物收集时的各区域几何与绘图区偏移 */
export type LinkFoundationComposition = Readonly<{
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
    title?: LinkFoundationRegionGeometry;
    /** 存在说明时的说明区域几何 */
    description?: LinkFoundationRegionGeometry;
    /** 主绘图区的布局与可见几何 */
    drawing: LinkFoundationRegionGeometry;
    /** 存在显式图例时的图例区域几何 */
    legend?: LinkFoundationRegionGeometry;
  }>;
}>;

type FoundationPlacementState = {
  regions: Partial<Record<FoundationRegionKey, LinkFoundationRegionGeometry>>;
  drawingOffset?: Readonly<Position>;
};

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

/** 抛出外框组合阶段不变量错误 */
export const foundationCompositionFailure = (reason: string): never => {
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FoundationCompositionFailed,
    message: `Diagram Foundation could not expose its canonical Layout placement: ${reason}`,
    details: { stage: 'assemble', path: [], reason },
  });
};

/** Diagram 外框布局完成后的面板几何与区域句柄 */
export type LinkFoundationPanel = {
  frame: SurfaceFrame;
  regions: Array<FoundationRegion>;
  background?: LayoutChildHandle;
  border?: LayoutChildHandle;
  normalize?: Readonly<BoundsRect>;
};

/** Diagram 外框 `layout` 透传给 `compose` 的面板与领域数据 */
export type LinkFoundationLayoutOutput<TPayload> = {
  panel: LinkFoundationPanel;
  payload: TPayload;
};

/** 求解 Link 外框布局所需的输入参数 */
export type InputLinkFoundationLayout<TPayload> = {
  foundation: CanonicalLinkFoundation;
  drawing: IRScope;
  selected: LayoutChildHandle;
  context: CompositeLayoutContext;
  request: CompositeLayoutRequest;
  payload: TPayload;
  normalize?: Readonly<BoundsRect>;
};

/** 求解 Diagram 外框各区域布局并生成背景、边框与区域定位信息，同时透传领域数据给输出阶段 */
export const layoutLinkFoundation = <TPayload>({
  foundation,
  drawing,
  selected,
  context,
  request,
  payload,
  normalize,
}: InputLinkFoundationLayout<TPayload>): CompositeLayoutResult<LinkFoundationLayoutOutput<TPayload>> => {
  const surface = lowerLinkFoundation(foundation, drawing);
  const bounds = normalize ? { ...normalize, x: 0, y: 0 } : context.getAllocationBounds(selected);
  const content = layoutFoundationRegions(context, {
    root: surface.child,
    proposal: calculateSurfaceContentProposal(surface, request.proposal),
    drawing: selected,
    bounds,
    singleHeading: foundation.presentation?.title ? 'title' : 'description',
    requestedAxis: request.kind === 'contribution' ? request.axis : undefined,
  });
  const frame = layoutSurfaceFrame(
    request.kind === 'contribution' ? { padding: surface.padding } : surface,
    request.proposal,
    content,
  );
  const { allocationBounds } = frame;
  if (request.kind === 'contribution') {
    const { width, height } = allocationBounds,
      { axis } = request;
    return {
      kind: 'contribution',
      contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
    };
  }
  const background =
    frame.background &&
    selectDiagramPart(context, 'frame:background:' + JSON.stringify(allocationBounds), frame.background);
  const border =
    frame.border && selectDiagramPart(context, 'frame:border:' + JSON.stringify(allocationBounds), frame.border);
  const regions = content.regions;
  const placements = regions.map(({ handle: layout, x, y, key }) => ({
    layout,
    environment: {
      scopes: [
        {
          transforms: [
            {
              kind: 'translate' as const,
              x: x + frame.translation.x - (key === 'drawing' ? (normalize?.x ?? 0) : 0),
              y: y + frame.translation.y - (key === 'drawing' ? (normalize?.y ?? 0) : 0),
            },
          ],
        },
      ],
    },
  }));
  return {
    kind: 'layout',
    layout: {
      allocationBounds,
      placements: [
        ...placements,
        ...(background ? [{ layout: background }] : []),
        ...(border ? [{ layout: border }] : []),
      ],
      outputInput: { panel: { frame, regions, background, border, normalize }, payload },
    },
  };
};

/** 按外框布局结果组装最终作用域子树，并在开启产物收集时汇总各区域几何 */
export const buildLinkFoundation = (
  { frame, regions, background, border, normalize }: LinkFoundationPanel,
  ctx: CompositeOutputContext,
): LinkFoundationComposition => {
  const { allocationBounds, clip, translation } = frame;
  const state: FoundationPlacementState = { regions: {} };
  let visual: BoundsRect | undefined;
  const children = regions.map(({ key, x, y, handle, allocationBounds: bounds }) => {
    const offset: Position = [x + translation.x, y + translation.y];
    const origin = key === 'drawing' ? normalize : undefined;
    if (ctx.shouldCaptureArtifacts) {
      const local = ctx.measureVisualBounds(handle);
      const translated: Position = [offset[0] - (origin?.x ?? 0), offset[1] - (origin?.y ?? 0)];
      // 空区域保持公开数值格式，但不能充当真实的点参与整个外框的合并
      const visualBounds = local ? translateRect(local, translated) : { x: 0, y: 0, width: 0, height: 0 };
      state.regions[key] = { allocationBounds: translateRect(bounds, offset), visualBounds };
      if (key === 'drawing') state.drawingOffset = offset;
      if (local) visual = mergeBoundsRects(visual, visualBounds);
    }
    return ctx.createScope(
      {
        ...(key === 'title' || key === 'description' ? { defaults: { reset: ['node'] } } : {}),
        transforms: [{ kind: 'translate', x: offset[0] - (origin?.x ?? 0), y: offset[1] - (origin?.y ?? 0) }],
      },
      [ctx.placeChild(handle)],
    );
  });
  const output = [
    ctx.createScope({}, [
      ...(background ? [ctx.placeChild(background)] : []),
      ctx.createScope({ zIndex: 0, ...(clip ? { clip } : {}) }, children),
      ...(border ? [ctx.placeChild(border)] : []),
    ]),
  ];
  if (!ctx.shouldCaptureArtifacts) return { allocationBounds, children: output };
  if (clip && visual) visual = intersectRect(visual, allocationBounds);
  for (const decoration of [background, border])
    if (decoration) {
      const actual = ctx.measureVisualBounds(decoration);
      if (actual) visual = mergeBoundsRects(visual, actual);
    }
  if (!state.regions.drawing) return foundationCompositionFailure('Drawing placement is missing.');
  return {
    allocationBounds,
    children: output,
    visualBounds: visual ?? { x: 0, y: 0, width: 0, height: 0 },
    regions: { ...state.regions, drawing: state.regions.drawing },
    drawingOffset: state.drawingOffset,
  };
};
