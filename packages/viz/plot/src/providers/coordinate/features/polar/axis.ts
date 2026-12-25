import type { Position, Vector2 } from '@retikz/math';
import { DEG_TO_RAD, pointAtArcAngle } from '@retikz/math';

import type {
  AxisBaselineLayout,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
} from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { PolarCoordinateFrame, PolarGuideContext } from '../../../../geometry';
import {
  axisTitlePlacementRatioOf,
  buildPolarFixedRadiusCurve,
  calculateShiftedAxisTitlePosition,
} from '../../../../geometry';
import type { IRPlotAxisGuide } from '../../../../schemas';
import { AxisPlacementKind } from '../../../../schemas';
import {
  DEFAULT_AXIS_LABEL_GAP,
  buildGuideTextMeasurement,
  calculateRotatedBoxSize,
  snapTrigZero,
} from '../../../../shared';
import type { Segment } from '../../_shared';
import {
  assertNoCartesianOnlyAxisLineGeometry,
  axisLineStyleOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  calculateAxisTickLength,
  axisTickLineStyleOf,
  finalizeAxisLayout,
  resolveAxisTitle,
  resolveAxisTitleRotation,
  resolveAxisTitleTextStyle,
  hasAxisTickShape,
  layoutTickLabels,
} from '../../_shared';
import { layoutPolarAngularLabel } from './layout';

/** 极坐标点投影的窄返回值 helper；角度或半径非有限时返回 [NaN, NaN] 使上游契约破坏显性暴露 */
const finitePolarPoint = (center: Position, angleDeg: number, radius: number): Position =>
  Number.isFinite(angleDeg) && Number.isFinite(radius) ? pointAtArcAngle(center, radius, angleDeg) : [NaN, NaN];

/** 布局极坐标角向轴，沿 outerRadius 生成轴线曲线、径向刻度与象限外展标签 */
const layoutAngularAxis = (
  guide: IRPlotAxisGuide,
  guideContext: PolarGuideContext,
  frame: PolarCoordinateFrame,
): CoordinateAxisLayout | null => {
  const measure = guideContext.textMeasurer;

  const { fontSize, labelGap: configuredLabelGap, angularTicks } = guideContext;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const ticks = angularTicks;
  const scale = frame.primary;
  let outer = frame.outerRadius;
  let radialSign: 1 | -1 = 1;
  if (guide.placement?.kind === AxisPlacementKind.Edge) {
    const offset = guide.placement.offset ?? 0;
    if (guide.placement.edge === 'outer') {
      outer = frame.outerRadius + offset;
    } else if (guide.placement.edge === 'inner') {
      outer = Math.max(0, frame.innerRadius - offset);
      radialSign = -1;
    } else {
      throw new RetikzPlotError(`plot: unsupported polar angular axis edge "${guide.placement.edge}"`);
    }
  }
  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;

  const axisLineStyle = axisLineStyleOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);

  const baseline: AxisBaselineLayout | undefined = (() => {
    if (axisLineStyle === false) return undefined;
    const commands = buildPolarFixedRadiusCurve(frame, outer);
    return commands === null ? undefined : { commands };
  })();

  const tickLines: Array<Segment> | undefined =
    tickLineStyle === false || ticks.values.length === 0
      ? undefined
      : ticks.values.map(value => {
          const theta = scale.coordinate(value);
          return [
            finitePolarPoint(frame.center, theta, outer),
            finitePolarPoint(frame.center, theta, Math.max(0, outer + radialSign * tickLength)),
          ];
        });

  const tickShapes: Array<AxisTickShapePlacement> | undefined =
    !shapeTickEnabled || ticks.values.length === 0
      ? undefined
      : ticks.values.map(value => {
          const theta = scale.coordinate(value);
          const point = finitePolarPoint(frame.center, theta, outer);
          const radians = theta * DEG_TO_RAD;

          return {
            point,
            normal: [Math.cos(radians) * radialSign, Math.sin(radians) * radialSign],
            tangent: [-Math.sin(radians), Math.cos(radians)],
          };
        });

  const [angleRangeStart, angleRangeEnd] = scale.range();
  const frameAngularSign = frame.endAngle >= frame.startAngle ? 1 : -1;
  const isAngularReversed =
    angleRangeStart !== angleRangeEnd && (angleRangeEnd >= angleRangeStart ? 1 : -1) !== frameAngularSign;
  const [angleStart, angleEnd] = isAngularReversed
    ? [frame.endAngle, frame.startAngle]
    : [frame.startAngle, frame.endAngle];
  const tangentSign = angleEnd >= angleStart ? 1 : -1;

  const tickLabels: Array<AxisTextLayout> = showLabels
    ? (() => {
        const tickTangents: Array<Vector2> = [];
        const items = ticks.values.map((value, index): AxisTextLayout => {
          const theta = scale.coordinate(value);
          const thetaRadians = theta * DEG_TO_RAD;
          tickTangents.push([
            snapTrigZero(-Math.sin(thetaRadians) * tangentSign),
            snapTrigZero(Math.cos(thetaRadians) * tangentSign),
          ]);
          const text = ticks.labels[index] ?? '';
          const labelLayout = layoutPolarAngularLabel(
            { center: frame.center, outerRadius: outer },
            { angle: theta, text, style: tickLabelStyle },
            {
              fontSize,
              measure,
              radialOffset: tickLength + tickLabelGap,
              direction: radialSign,
            },
          );

          return {
            text,
            position: labelLayout.position,
            size: labelLayout.size,
            textAlign: tickLabelStyle.textAlign ?? labelLayout.align,
          };
        });

        return layoutTickLabels(guide, items, {
          mode: 'generic',
          axis: 'both',
          tickTangents,
        });
      })()
    : [];

  const title: AxisTextLayout | undefined = (() => {
    const resolvedTitle = resolveAxisTitle(guide);
    if (resolvedTitle === null) return undefined;

    const placementRatio = axisTitlePlacementRatioOf(resolvedTitle.placement);
    const titleAngle = angleStart + (angleEnd - angleStart) * placementRatio;
    const titleRadians = titleAngle * DEG_TO_RAD;
    const axisTangent: Vector2 = [-Math.sin(titleRadians) * tangentSign, Math.cos(titleRadians) * tangentSign];
    const axisNormal: Vector2 = [Math.cos(titleRadians) * radialSign, Math.sin(titleRadians) * radialSign];
    const rotate = resolveAxisTitleRotation(resolvedTitle, undefined, axisTangent);
    const titleStyle = resolveAxisTitleTextStyle(resolvedTitle, axisTangent);
    const unrotatedSize = measure(buildGuideTextMeasurement(resolvedTitle.text, titleStyle, fontSize));
    const titleSize = calculateRotatedBoxSize(unrotatedSize, rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...tickLabels.map(label => {
        const size = calculateRotatedBoxSize(label.size, label.rotate ?? 0);
        return Math.abs(axisNormal[0]) * size.width + Math.abs(axisNormal[1]) * size.height;
      }),
    );
    const titleOffset =
      tickLength +
      tickLabelGap +
      labelBand +
      (resolvedTitle.padding ?? labelGap) +
      (Math.abs(axisNormal[0]) * titleSize.width + Math.abs(axisNormal[1]) * titleSize.height) / 2;
    const basePosition = finitePolarPoint(frame.center, titleAngle, Math.max(0, outer + radialSign * titleOffset));

    return {
      text: resolvedTitle.text,
      position: calculateShiftedAxisTitlePosition(basePosition, axisTangent, axisNormal, resolvedTitle.shift),
      size: unrotatedSize,
      ...(rotate !== undefined ? { rotate } : {}),
      ...(titleStyle.textAlign !== undefined ? { textAlign: titleStyle.textAlign } : {}),
    };
  })();

  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines !== undefined ? { tickLines } : {}),
    ...(tickShapes !== undefined ? { tickShapes } : {}),
    tickLabels,
    ...(title !== undefined ? { title } : {}),
  });
};

/** 布局极坐标径向轴，沿 startAngle 复用映射投影生成轴线、垂直刻度与标签 */
const layoutRadialAxis = (
  guide: IRPlotAxisGuide,
  guideContext: PolarGuideContext,
  frame: PolarCoordinateFrame,
): CoordinateAxisLayout | null => {
  const measure = guideContext.textMeasurer;

  const { fontSize, labelGap: configuredLabelGap, radialTicks } = guideContext;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const ticks = radialTicks;
  const scale = frame.secondary;
  let baseAngle = frame.startAngle;
  let radialOffset = 0;
  let edgeSign: 1 | -1 = -1;
  if (guide.placement?.kind === AxisPlacementKind.Edge) {
    if (guide.placement.edge === 'start') {
      baseAngle = frame.startAngle;
      edgeSign = -1;
    } else if (guide.placement.edge === 'end') {
      baseAngle = frame.endAngle;
      edgeSign = 1;
    } else {
      throw new RetikzPlotError(`plot: unsupported polar radial axis edge "${guide.placement.edge}"`);
    }
    radialOffset = guide.placement.offset ?? 0;
  }
  // 与 mark 及多边形网格共用映射后投影；无效比例尺输出沿用显性非有限坐标
  const projectRawRadius = (radius: number): Position => frame.projectMappedRoles([baseAngle, radius]) ?? [NaN, NaN];
  const unitPoint = projectRawRadius(1);
  const direction = Math.atan2(unitPoint[1] - frame.center[1], unitPoint[0] - frame.center[0]);
  const axisTangent: Vector2 = [Math.cos(direction), Math.sin(direction)];
  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;

  // 由原生边（start/end）和扇区扫描方向统一推导外法向，轴线外移、刻度、标签与标题均指向扇区外侧
  const tangent: Vector2 = [-axisTangent[1], axisTangent[0]];
  const sweepSign: 1 | -1 = frame.endAngle >= frame.startAngle ? 1 : -1;
  const outwardNormal: Vector2 = [edgeSign * sweepSign * tangent[0], edgeSign * sweepSign * tangent[1]];
  const projectRadius = (radius: number): Position => {
    const raw = projectRawRadius(radius);
    return radialOffset === 0
      ? raw
      : [raw[0] + outwardNormal[0] * radialOffset, raw[1] + outwardNormal[1] * radialOffset];
  };

  const axisLineStyle = axisLineStyleOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);

  const baseline: AxisBaselineLayout | undefined =
    axisLineStyle === false
      ? undefined
      : {
          commands: [
            { kind: 'move', to: projectRadius(frame.innerRadius) },
            { kind: 'line', to: projectRadius(frame.outerRadius) },
          ],
        };

  const tickLines: Array<Segment> | undefined =
    tickLineStyle === false || ticks.values.length === 0
      ? undefined
      : ticks.values.map(value => {
          const radius = scale.coordinate(value);
          const point = projectRadius(radius);
          return [point, [point[0] + outwardNormal[0] * tickLength, point[1] + outwardNormal[1] * tickLength]];
        });

  const tickShapes: Array<AxisTickShapePlacement> | undefined =
    !shapeTickEnabled || ticks.values.length === 0
      ? undefined
      : ticks.values.map(value => {
          const radius = scale.coordinate(value);
          const point = projectRadius(radius);

          return {
            point,
            normal: outwardNormal,
            tangent: axisTangent,
          };
        });

  const tickLabels: Array<AxisTextLayout> = showLabels
    ? layoutTickLabels(
        guide,
        ticks.values.map((value, index): AxisTextLayout => {
          const radius = scale.coordinate(value);
          const point = projectRadius(radius);
          const text = ticks.labels[index];

          // 标签在刻度外侧（与刻度同侧、沿 outwardNormal），偏移 = 刻度长 + gap + 半字高
          const size = measure(buildGuideTextMeasurement(text, tickLabelStyle, fontSize));
          const offset =
            tickLength +
            tickLabelGap +
            (Math.abs(outwardNormal[0]) * size.width + Math.abs(outwardNormal[1]) * size.height) / 2;
          const position: Position = [point[0] + outwardNormal[0] * offset, point[1] + outwardNormal[1] * offset];

          return {
            text,
            position,
            size,
            ...(tickLabelStyle.textAlign !== undefined ? { textAlign: tickLabelStyle.textAlign } : {}),
          };
        }),
        { mode: 'generic', axis: 'both', axisTangent },
      )
    : [];

  const title: AxisTextLayout | undefined = (() => {
    const resolvedTitle = resolveAxisTitle(guide);
    if (resolvedTitle === null) return undefined;

    const [radiusRangeStart, radiusRangeEnd] = scale.range();
    const isRadialReversed = radiusRangeStart > radiusRangeEnd;
    const [radiusStart, radiusEnd] = isRadialReversed
      ? [frame.outerRadius, frame.innerRadius]
      : [frame.innerRadius, frame.outerRadius];
    const radialDirectionSign = isRadialReversed ? -1 : 1;
    const directedAxisTangent: Vector2 = [axisTangent[0] * radialDirectionSign, axisTangent[1] * radialDirectionSign];
    const placementRatio = axisTitlePlacementRatioOf(resolvedTitle.placement);
    const titleRadius = radiusStart + (radiusEnd - radiusStart) * placementRatio;
    const titlePoint = projectRadius(titleRadius);
    const axisNormal: Vector2 = outwardNormal;
    const rotate = resolveAxisTitleRotation(resolvedTitle, undefined, axisTangent);
    const titleStyle = resolveAxisTitleTextStyle(resolvedTitle, directedAxisTangent);
    const unrotatedSize = measure(buildGuideTextMeasurement(resolvedTitle.text, titleStyle, fontSize));
    const titleSize = calculateRotatedBoxSize(unrotatedSize, rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...tickLabels.map(label => {
        const size = calculateRotatedBoxSize(label.size, label.rotate ?? 0);
        return Math.abs(axisNormal[0]) * size.width + Math.abs(axisNormal[1]) * size.height;
      }),
    );
    const offset =
      tickLength +
      tickLabelGap +
      labelBand +
      (resolvedTitle.padding ?? labelGap) +
      (Math.abs(axisNormal[0]) * titleSize.width + Math.abs(axisNormal[1]) * titleSize.height) / 2;
    const basePosition: Position = [titlePoint[0] + axisNormal[0] * offset, titlePoint[1] + axisNormal[1] * offset];

    return {
      text: resolvedTitle.text,
      position: calculateShiftedAxisTitlePosition(basePosition, directedAxisTangent, axisNormal, resolvedTitle.shift),
      size: unrotatedSize,
      ...(rotate !== undefined ? { rotate } : {}),
      ...(titleStyle.textAlign !== undefined ? { textAlign: titleStyle.textAlign } : {}),
    };
  })();

  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines !== undefined ? { tickLines } : {}),
    ...(tickShapes !== undefined ? { tickShapes } : {}),
    tickLabels,
    ...(title !== undefined ? { title } : {}),
  });
};

/** 校验并布局极坐标角向或径向坐标轴（拦截仅笛卡尔支持的 placement / crossing / endpoint） */
export const layoutPolarAxis = (
  guide: IRPlotAxisGuide,
  guideContext: PolarGuideContext,
  frame: PolarCoordinateFrame,
): CoordinateAxisLayout | null => {
  assertNoCartesianOnlyAxisLineGeometry(guide);
  if (guide.placement?.kind === AxisPlacementKind.Origin) {
    throw new RetikzPlotError('plot: origin axis placement is only supported for cartesian axes');
  }
  if (guide.placement?.kind === AxisPlacementKind.Side) {
    throw new RetikzPlotError('plot: side axis placement is not supported for polar axes');
  }
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
  }
  if (guide.ticks?.endpoint !== undefined) {
    throw new RetikzPlotError('plot: ticks.endpoint is only supported for cartesian axes');
  }

  return guide.dimension === 'x'
    ? layoutAngularAxis(guide, guideContext, frame)
    : layoutRadialAxis(guide, guideContext, frame);
};
