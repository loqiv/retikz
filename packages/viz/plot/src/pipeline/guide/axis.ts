import type { IRNode, IRNodeLayout, IRNodeStyle, IRPath, IRScope, IRStep } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import { isFiniteNumber, isFinitePoint, pointAtArcAngle } from '@retikz/math';

import type {
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
  CoordinateCurve,
  ProvenanceContext,
} from '../../contract';
import { buildGuideLayerMeta, formatGuideLayerId } from '../../contract';
import type { AxisShapeTickMarkToken, Segment } from '../../providers';
import {
  axisLineStyleOf,
  axisShapeTickMarkOf,
  axisTickLabelStyleOf,
  axisTickLineStyleOf,
  guideLineStyleProps,
  resolveAxisTitle,
  shapeTickMarkSizeOf,
  vectorAngleDegrees,
} from '../../providers';
import type { IRPlotAxisGuide, IRPlotGuideLineStyle, IRPlotGuideTextStyle } from '../../schemas';
import { AxisTickShapeOrientation, PlotLayerZIndex } from '../../schemas';
import { buildGuideTextSourceProps } from './text';

/** 发射坐标轴 Core `IRScope` 时使用的选项 */
export type CoordinateAxisEmitOptions = Readonly<{
  /** 引导标签与标题使用的基础字号 */
  fontSize: number;
  /** 溯源上下文 */
  provenance?: ProvenanceContext;
}>;

const axisTickShapeBaseRotationOf = (
  orientation: AxisTickShapeOrientation | undefined,
  placement: AxisTickShapePlacement,
): number => {
  switch (orientation) {
    case AxisTickShapeOrientation.Outward:
      return vectorAngleDegrees(placement.normal);
    case AxisTickShapeOrientation.Inward:
      return vectorAngleDegrees(placement.normal) + 180;
    case AxisTickShapeOrientation.Axis:
      return vectorAngleDegrees(placement.tangent);
    default:
      return 0;
  }
};

const axisTickShapeRotationOf = (
  mark: AxisShapeTickMarkToken,
  placement: AxisTickShapePlacement,
): number | undefined => {
  const rotate = axisTickShapeBaseRotationOf(mark.orientation, placement) + (mark.rotate ?? 0);
  return rotate === 0 ? undefined : rotate;
};

const guideTextStyleWithoutAlign = (
  style: Omit<IRPlotGuideTextStyle, 'textAlign'>,
): Omit<IRPlotGuideTextStyle, 'textAlign'> => ({
  ...(style.font !== undefined ? { font: style.font } : {}),
  ...(style.textColor !== undefined ? { textColor: style.textColor } : {}),
  ...(style.opacity !== undefined ? { opacity: style.opacity } : {}),
  ...(style.lineHeight !== undefined ? { lineHeight: style.lineHeight } : {}),
  ...(style.textWrap !== undefined ? { textWrap: style.textWrap } : {}),
  ...(style.textOverflow !== undefined ? { textOverflow: style.textOverflow } : {}),
  ...(style.maxTextWidth !== undefined ? { maxTextWidth: style.maxTextWidth } : {}),
});

const segmentsToPath = (segments: ReadonlyArray<Segment>, style?: IRPlotGuideLineStyle): IRPath | null => {
  if (segments.length === 0) return null;

  const steps: Array<IRStep> = segments.flatMap(([from, to]) => [
    { type: 'step', kind: 'move', to: [from[0], from[1]] },
    { type: 'step', kind: 'line', to: [to[0], to[1]] },
  ]);

  return { type: 'path', style: guideLineStyleProps(style), children: steps };
};

const buildAxisTickShapeNodes = (
  guide: IRPlotAxisGuide,
  placements: ReadonlyArray<AxisTickShapePlacement>,
): Array<IRNode> => {
  const mark = axisShapeTickMarkOf(guide);
  if (mark === null) return [];

  const { width, height, offset } = shapeTickMarkSizeOf(mark);
  const style: IRNodeStyle = {
    fill: mark.fill ?? 'currentColor',
    ...(mark.stroke !== undefined ? { stroke: mark.stroke } : {}),
    ...(mark.strokeWidth !== undefined ? { strokeWidth: mark.strokeWidth } : {}),
    ...(mark.dashPattern !== undefined ? { dashPattern: mark.dashPattern } : {}),
    ...(mark.dashOffset !== undefined ? { dashOffset: mark.dashOffset } : {}),
    ...(mark.lineCap !== undefined ? { lineCap: mark.lineCap } : {}),
    ...(mark.lineJoin !== undefined ? { lineJoin: mark.lineJoin } : {}),
    ...(mark.opacity !== undefined ? { opacity: mark.opacity } : {}),
  };
  const layout: IRNodeLayout = {
    padding: 0,
    minimumSize: { width, height },
  };

  return placements.map((placement): IRNode => {
    const rotate = axisTickShapeRotationOf(mark, placement);
    return {
      type: 'node',
      position: [placement.point[0] + placement.normal[0] * offset, placement.point[1] + placement.normal[1] * offset],
      shape: mark.shape,
      ...(rotate !== undefined ? { rotate } : {}),
      style,
      layout,
    };
  });
};

const emitAxisTextNode = (
  item: AxisTextLayout,
  baseStyle: Omit<IRPlotGuideTextStyle, 'textAlign'>,
  fontSize: number,
): IRNode => {
  const itemStyle = item.style !== undefined ? guideTextStyleWithoutAlign(item.style) : undefined;
  const mergedFont =
    baseStyle.font !== undefined || itemStyle?.font !== undefined
      ? { ...baseStyle.font, ...itemStyle?.font }
      : undefined;
  const mergedStyle: IRPlotGuideTextStyle = {
    ...baseStyle,
    ...(itemStyle ?? {}),
    ...(mergedFont !== undefined ? { font: mergedFont } : {}),
    ...(item.textAlign !== undefined ? { textAlign: item.textAlign } : {}),
  };

  return {
    type: 'node',
    position: [item.position[0], item.position[1]],
    text: item.text,
    ...buildGuideTextSourceProps(mergedStyle, fontSize),
    ...(item.rotate !== undefined ? { rotate: item.rotate } : {}),
  };
};

const emitAxisLayer = (
  guide: IRPlotAxisGuide,
  layout: CoordinateAxisLayout | null,
  options: CoordinateAxisEmitOptions,
): IRScope | null => {
  if (layout === null) return null;

  const axisChildren: Array<IRPath | IRNode> = [];
  const axisLineStyle = axisLineStyleOf(guide);
  if (layout.baseline !== undefined && axisLineStyle !== false) {
    const steps = coordinateCurveToSteps(layout.baseline.curve);
    if (steps !== null) {
      axisChildren.push({
        type: 'path',
        style: axisLineStyle,
        ...(layout.baseline.arrow !== undefined ? { arrow: layout.baseline.arrow } : {}),
        children: steps,
      });
    }
  }

  const tickLineStyle = axisTickLineStyleOf(guide);
  if (layout.tickLines !== undefined && layout.tickLines.length > 0 && tickLineStyle !== false) {
    const tickPath = segmentsToPath(layout.tickLines, tickLineStyle);
    if (tickPath !== null) axisChildren.push(tickPath);
  }

  if (layout.tickShapes !== undefined && layout.tickShapes.length > 0) {
    axisChildren.push(...buildAxisTickShapeNodes(guide, layout.tickShapes));
  }

  const rawTickLabelStyle = axisTickLabelStyleOf(guide);
  const tickLabelBaseStyle = rawTickLabelStyle === false ? {} : guideTextStyleWithoutAlign(rawTickLabelStyle);
  for (const label of layout.tickLabels) {
    axisChildren.push(emitAxisTextNode(label, tickLabelBaseStyle, options.fontSize));
  }

  if (layout.title !== undefined) {
    const resolvedTitle = resolveAxisTitle(guide);
    const titleBaseStyle = resolvedTitle === null ? {} : guideTextStyleWithoutAlign(resolvedTitle);
    axisChildren.push(emitAxisTextNode(layout.title, titleBaseStyle, options.fontSize));
  }

  if (axisChildren.length === 0) return null;

  return {
    type: 'scope',
    ...buildGuideScopeProps(guide, 'axis', options.provenance),
    children: axisChildren,
    defaults: {
      path: {
        style: { stroke: 'currentColor' },
      },
      node: {
        style: { stroke: 'none', fill: 'none' },
        layout: { padding: 0 },
      },
    },
  };
};

/** 将领域几何曲线转换为 Core Path 步骤序列；曲线退化或存在非有限坐标时返回 `null` */
export const coordinateCurveToSteps = (curve: CoordinateCurve): Array<IRStep> | null => {
  switch (curve.kind) {
    case 'polyline': {
      if (curve.points.length < 2) return null;
      for (const point of curve.points) {
        if (!isFinitePoint(point)) return null;
      }
      const steps: Array<IRStep> = [
        { type: 'step', kind: 'move', to: [curve.points[0][0], curve.points[0][1]] },
        ...curve.points.slice(1).map((point): IRStep => ({ type: 'step', kind: 'line', to: [point[0], point[1]] })),
      ];
      if (curve.closed) steps.push({ type: 'step', kind: 'cycle' });
      return steps;
    }
    case 'circle': {
      if (!isFinitePoint(curve.center) || !isFiniteNumber(curve.radius) || curve.radius <= 0) {
        return null;
      }
      return [
        { type: 'step', kind: 'move', to: [curve.center[0], curve.center[1]] },
        { type: 'step', kind: 'circlePath', radius: curve.radius },
      ];
    }
    case 'arc': {
      if (
        !isFinitePoint(curve.center) ||
        !isFiniteNumber(curve.radius) ||
        curve.radius <= 0 ||
        !isFiniteNumber(curve.startAngle) ||
        !isFiniteNumber(curve.endAngle)
      ) {
        return null;
      }
      const start = pointAtArcAngle(curve.center, curve.radius, curve.startAngle);
      return [
        { type: 'step', kind: 'move', to: [start[0], start[1]] },
        {
          type: 'step',
          kind: 'arc',
          startAngle: curve.startAngle,
          endAngle: curve.endAngle,
          radius: curve.radius,
          center: [curve.center[0], curve.center[1]],
        },
      ];
    }
  }
};

/** 生成轴或网格作用域的 `id`、`meta` 与 `zIndex`；未启用溯源时仅在 axis 且显式提供 `guide.id` 时绑定裸 id */
export const buildGuideScopeProps = (
  guide: IRPlotAxisGuide,
  layer: 'axis' | 'grid',
  context: ProvenanceContext | undefined,
): { id?: string; meta?: JsonObject; zIndex: number } => {
  const zIndex = layer === 'grid' ? PlotLayerZIndex.Grid : (guide.zIndex ?? PlotLayerZIndex.Axis);
  if (!context) return { ...(layer === 'axis' && guide.id ? { id: guide.id } : {}), zIndex };

  const id = formatGuideLayerId(context.plotId, {
    guideId: guide.id,
    layer,
    dimension: guide.dimension,
    coordinateView: guide.coordinateView,
  });

  return { ...(id !== undefined ? { id } : {}), meta: buildGuideLayerMeta(layer, guide.dimension), zIndex };
};

/** 批量将坐标轴布局槽位发射为 Core `IRScope` 列表（自动跳过空轴槽位） */
export const emitCoordinateAxisLayers = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  layouts: ReadonlyArray<CoordinateAxisLayout | null>,
  options: CoordinateAxisEmitOptions,
): Array<IRScope> => {
  const layers: Array<IRScope> = [];
  for (let index = 0; index < guides.length; index += 1) {
    const layer = emitAxisLayer(guides[index], layouts[index] ?? null, options);
    if (layer !== null) layers.push(layer);
  }
  return layers;
};
