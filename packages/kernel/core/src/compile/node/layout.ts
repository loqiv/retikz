import { DEG_TO_RAD } from '@retikz/math';
import type { Position } from '@retikz/math';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { CanonicalNode } from '../../resolve';
import type { IRPosition } from '../../schemas';
import { Anchor } from '../../shared';
import { rect } from '../../shared/geometry';
import { hasPreparedOverall } from '../_shared';
import { calculateOuterBoundaryRect } from '../boundary';
import type { CompiledBoundaryGeometry } from '../boundary';
import { evaluatePosition } from '../reference';
import type { EvaluablePosition, PositionEvaluateContext } from '../reference';
import { alignmentGuidesOfNode } from './content';
import { measureNodeLabel, placeNodeLabel } from './label';
import { measureNodeBody } from './measure';
import { placeNode } from './placement';
import type {
  CompiledNode,
  CompiledNodeLayout,
  NodeCompileContext,
  NodeLayoutGeometry,
  NodeBodyLayoutResult,
  PreparedNodeLayout,
} from './types';

/** 按需组合当前能力绑定与布局几何，供统一边界查询和坐标投影消费，不复制几何或修改编译产物 */
export const projectNodeGeometry = (
  compiled: Pick<CompiledNode, 'shape' | 'boundary' | 'layout'>,
): CompiledBoundaryGeometry & { geometry: NodeLayoutGeometry } => ({
  shape: compiled.shape,
  boundary: compiled.boundary,
  geometry: compiled.layout.overall.geometry,
});

/** 以真实外框角点保留局部旋转，供上层继续变换 */
const projectNodeAllocation = (layout: CompiledNodeLayout) => {
  const outer = calculateOuterBoundaryRect(layout);
  return [Anchor.TopLeft, Anchor.TopRight, Anchor.BottomLeft, Anchor.BottomRight].map(anchor =>
    rect.anchor(outer, anchor),
  );
};

type NodePlacementContext = Omit<NodeCompileContext, 'round' | 'registerPaint' | 'registerClipPath'>;

const collectMissingPositionIds = (position: EvaluablePosition, context: PositionEvaluateContext): Array<string> => {
  if (typeof position === 'string')
    return context.lookupReference(position, 'position') === undefined ? [position] : [];
  if (Array.isArray(position)) return [];
  if ('direction' in position)
    return context.lookupReference(position.of, 'position') === undefined ? [position.of] : [];
  if ('of' in position) return collectMissingPositionIds(position.of, context);
  if ('between' in position) {
    return position.between.flatMap(endpoint => {
      if (typeof endpoint === 'string')
        return context.lookupReference(endpoint, 'position') === undefined ? [endpoint] : [];
      if (typeof endpoint === 'object' && 'id' in endpoint) {
        return context.lookupReference(endpoint.id, 'position') === undefined ? [endpoint.id] : [];
      }
      return [];
    });
  }
  if ('origin' in position && position.origin !== undefined) return collectMissingPositionIds(position.origin, context);
  return [];
};

/** 标签按定位前的主体取锚点，占位与对齐线使用最终位置 */
const prepareNodeLayout = (canon: CanonicalNode, context: NodePlacementContext, prepared?: PreparedNodeLayout) => {
  const { positionContext } = context;
  const measured = measureNodeBody(canon, context, prepared);
  const { content: contentLayout } = measured;
  const { size, offset } = measured.frame;
  const { margin, padding } = canon.layout;
  const paddingOffsetX = (padding.right - padding.left) / 2;
  const paddingOffsetY = (padding.bottom - padding.top) / 2;
  const { textWidth, textHeight, textBaselineOffsets, lines, inlineBlock } = contentLayout;
  const lineHeight = canon.text?.lineHeight ?? 0;
  const align = canon.text?.textAlign ?? 'middle';
  const rotateDeg = canon.layout.rotate;

  const { position } = canon.layout;
  const isAnchorPosition = !Array.isArray(position) && 'kind' in position;
  // 锚点定位的标签仍在初始主体上采样，最后随主体一起平移
  const initialPlacement = isAnchorPosition ? undefined : prepared?.placement;
  const center: IRPosition | null =
    isAnchorPosition || initialPlacement !== undefined
      ? [0, 0]
      : (evaluatePosition(position, positionContext)?.localPoint ?? null);

  if (!center) {
    const missingIds = !isAnchorPosition ? [...new Set(collectMissingPositionIds(position, positionContext))] : [];
    const detail =
      missingIds.length > 0
        ? `missing referenced node id(s): ${missingIds.map(id => `'${id}'`).join(', ')}`
        : 'polar.origin / at.of / between endpoint may reference an undefined node';
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `Cannot resolve position for node ${canon.id ?? '(unnamed)'}; ${detail}`,
      {
        details: {
          ...(context.irPath === undefined ? {} : { fieldPath: [...context.irPath, 'position'] }),
          ...(missingIds.length === 0 ? {} : { missingIds }),
        },
      },
    );
  }

  // 形状可声明外接矩形中心相对节点位置的偏移
  const aabbOffset = offset;
  const rectCenterX = initialPlacement?.rect.x ?? center[0] + paddingOffsetX + (aabbOffset?.[0] ?? 0);
  const rectCenterY = initialPlacement?.rect.y ?? center[1] + paddingOffsetY + (aabbOffset?.[1] ?? 0);
  const contentCenter: Position = initialPlacement?.contentCenter ?? [
    rectCenterX - paddingOffsetX,
    rectCenterY - paddingOffsetY,
  ];

  const provisional: CompiledNodeLayout = {
    geometry: {
      rect: {
        // x、y 为外接矩形几何中心
        x: rectCenterX,
        y: rectCenterY,
        width: size.width,
        height: size.height,
        // 几何层旋转角使用弧度
        rotate: rotateDeg * DEG_TO_RAD,
      },
      contentCenter,
      margin,
      contentSize: { width: textWidth, height: textHeight },
    },
    text:
      inlineBlock !== undefined
        ? {
            kind: 'inline',
            lines: inlineBlock.lines,
            align,
            lineHeight,
            baselineOffsets: textBaselineOffsets,
            font: canon.text!.font,
          }
        : lines === undefined
          ? undefined
          : {
              kind: 'plain',
              lines,
              align,
              lineHeight,
              baselineOffsets: textBaselineOffsets,
              font: canon.text!.font,
            },
  };

  const placement = prepared?.placement ?? placeNode(canon, provisional, context);
  const body = { ...provisional, geometry: { ...provisional.geometry, ...placement } };
  const allocationPoints = prepared?.allocationPoints ?? projectNodeAllocation(body);
  return {
    provisional,
    body,
    layout: { content: measured.content, frame: measured.frame, placement, allocationPoints },
  };
};

/**
 * 测量并定位主体，不排版附属标签或登记绘制资源
 * @param canon 已解析的节点
 * @param context 度量、定位、边界查询与舍入环境
 * @param prepared 调用方已核实对当前提案和引用仍有效的阶段
 * @returns 含外边距的主体四角、可用的对齐线及可传给完整编译的局部布局
 */
export const layoutNodeBody = (
  canon: CanonicalNode,
  context: Omit<NodeCompileContext, 'registerPaint' | 'registerClipPath'>,
  prepared?: PreparedNodeLayout,
): NodeBodyLayoutResult => {
  const { layout, body } = prepareNodeLayout(canon, context, prepared);
  const alignmentGuides = alignmentGuidesOfNode(body, context.round);
  return alignmentGuides === undefined ? { layout } : { layout, alignmentGuides };
};

/** 续用有效主体和标签阶段，完整布局命中时只补缺失的四角投影 */
export const layoutNode = (
  canon: CanonicalNode,
  context: NodePlacementContext,
  prepared?: PreparedNodeLayout,
): CompiledNode['layout'] => {
  if (hasPreparedOverall(prepared)) {
    return {
      ...prepared,
      allocationPoints: prepared.allocationPoints ?? projectNodeAllocation(prepared.overall),
    };
  }
  const { shape, boundary } = canon;
  const { layout, body, provisional } = prepareNodeLayout(canon, context, prepared);
  const measuredLabels = canon.labels.map(
    (label, index) => prepared?.labels?.[index]?.measurement ?? measureNodeLabel(label, context),
  );

  const labels = measuredLabels.map((measurement, index) => ({
    measurement,
    placement:
      prepared?.labels?.[index]?.placement ??
      placeNodeLabel({ shape, boundary, geometry: provisional.geometry }, measurement, canon.labels[index]),
  }));
  return {
    ...layout,
    labels,
    overall: {
      ...body,
      labels: labels.length === 0 ? undefined : labels.map(label => ({ ...label.measurement, ...label.placement })),
    },
  };
};
