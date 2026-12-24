import type { IRNode, IRPath, IRScope } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';
import { DEG_TO_RAD, pointAtArcAngle } from '@retikz/math';

import type { LoweredGuide, ProvenanceContext, TickSet } from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { IRPlotAxisGuide } from '../../../../schemas';
import { AxisPlacementKind } from '../../../../schemas';
import {
  DEFAULT_AXIS_LABEL_GAP,
  guideTextMeasurementOf,
  guideTextSourceProps,
  rotatedBoxSizeOf,
  snapTrigZero,
} from '../../../../shared';
import type { AxisGridTickResolvers, Segment } from '../../_shared';
import {
  assertNoCartesianOnlyAxisLineGeometry,
  axisGridStyleOf,
  axisGridTokenOf,
  axisLineStyleOf,
  axisMinorGridTokenOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  axisTickLengthOf,
  axisTickLineStyleOf,
  axisTickShapeNodesOf,
  axisTitleOf,
  axisTitlePlacementRatioOf,
  axisTitleRotateOf,
  axisTitleTextStyleOf,
  calculateAxisGridCoordinates,
  filterOverlappingGridCoordinates,
  gridCoordinateOf,
  guideScopeProps,
  hasAxisTickShape,
  layoutTickLabelNodes,
  rotatedLabelSizeOf,
  segmentsToPath,
  shiftedAxisTitlePosition,
} from '../../_shared';
import { polarFixedRadiusSteps } from './frame';
import { layoutPolarAngularLabel } from './layout';
import type { PolarCoordinateFrame, PolarGuideContext } from './types';

/** 极坐标点投影的窄返回值 helper；角度或半径非有限时返回 [NaN, NaN] 使上游契约破坏显性暴露 */
const finitePolarPoint = (center: Position, angleDeg: number, radius: number): Position =>
  Number.isFinite(angleDeg) && Number.isFinite(radius) ? pointAtArcAngle(center, radius, angleDeg) : [NaN, NaN];

/** frame 插值模式下的一条固定半径边界；退化 chord 骨架不产路径 */
const fixedRadiusPath = (frame: PolarCoordinateFrame, radius: number): IRPath | null => {
  const children = polarFixedRadiusSteps(frame, radius);
  return children === null ? null : { type: 'path', children };
};

/** 极坐标网格下沉输入（与笛卡尔 `InputCartesianGridLowering` 对称） */
export type InputPolarGridLowering = Readonly<{
  guide: IRPlotAxisGuide;
  frame: PolarCoordinateFrame;
  ticks: TickSet;
  tickResolvers: AxisGridTickResolvers;
  context: ProvenanceContext | undefined;
}>;

/** 由极坐标角向投影直接生成辐条网格，不触碰轴线与标签布局 */
export const lowerPolarAngularGrid = ({
  guide,
  frame,
  ticks,
  tickResolvers,
  context,
}: InputPolarGridLowering): IRScope | null => {
  if (!guide.grid) return null;

  const scale = frame.primary;
  const outer = frame.outerRadius;
  // 分类间方向也沿 chord 边界投影，避免端点网格伸到外接圆
  const projectGridPoint = (angle: number, radius: number): Position =>
    frame.projectMappedRoles([angle, radius]) ?? [NaN, NaN];
  const grid = axisGridTokenOf(guide);
  const majorBandPosition = grid?.bandPosition;
  const majorCoordinates = calculateAxisGridCoordinates(scale, ticks, {
    options: grid,
    coordinate: value => gridCoordinateOf(scale, value, majorBandPosition),
    resolvers: tickResolvers,
  });
  const spokes: Array<Segment> = majorCoordinates.map(theta => [
    projectGridPoint(theta, frame.innerRadius),
    projectGridPoint(theta, outer),
  ]);
  const gridPath = segmentsToPath(spokes, { opacity: 0.15, ...axisGridStyleOf(grid) });

  const minorGrid = axisMinorGridTokenOf(grid);
  const minorBandPosition = minorGrid?.bandPosition ?? majorBandPosition;
  const minorTicks =
    minorGrid === undefined
      ? null
      : filterOverlappingGridCoordinates(
          calculateAxisGridCoordinates(scale, ticks, {
            options: minorGrid,
            coordinate: value => gridCoordinateOf(scale, value, minorBandPosition),
            resolvers: tickResolvers,
          }),
          majorCoordinates,
        );
  const minorSpokes: Array<Segment> =
    minorTicks === null
      ? []
      : minorTicks.map(theta => [projectGridPoint(theta, frame.innerRadius), projectGridPoint(theta, outer)]);
  const minorGridPath = segmentsToPath(minorSpokes, { opacity: 0.08, ...axisGridStyleOf(minorGrid) });

  const gridChildren = [gridPath, minorGridPath].filter((path): path is IRPath => path !== null);
  if (gridChildren.length === 0) return null;

  return {
    type: 'scope',
    ...guideScopeProps(guide, 'grid', context),
    children: gridChildren,
    defaults: {
      path: {
        style: { stroke: 'currentColor' },
      },
    },
  };
};

/** 由极坐标径向投影直接生成同心环或多边形网格，不触碰轴线与标签布局 */
export const lowerPolarRadialGrid = ({
  guide,
  frame,
  ticks,
  tickResolvers,
  context,
}: InputPolarGridLowering): IRScope | null => {
  if (!guide.grid) return null;

  const scale = frame.secondary;
  const grid = axisGridTokenOf(guide);
  const majorBandPosition = grid?.bandPosition;
  const majorCoordinates = calculateAxisGridCoordinates(scale, ticks, {
    options: grid,
    coordinate: value => gridCoordinateOf(scale, value, majorBandPosition),
    resolvers: tickResolvers,
  });
  const rings: Array<IRPath> = majorCoordinates
    .filter(radius => Number.isFinite(radius) && radius > 0)
    .flatMap(radius => {
      const path = fixedRadiusPath(frame, radius);
      return path === null ? [] : [{ ...path, style: { ...path.style, opacity: 0.15, ...axisGridStyleOf(grid) } }];
    });

  const minorGrid = axisMinorGridTokenOf(grid);
  const minorBandPosition = minorGrid?.bandPosition ?? majorBandPosition;
  const minorTicks =
    minorGrid === undefined
      ? null
      : filterOverlappingGridCoordinates(
          calculateAxisGridCoordinates(scale, ticks, {
            options: minorGrid,
            coordinate: value => gridCoordinateOf(scale, value, minorBandPosition),
            resolvers: tickResolvers,
          }),
          majorCoordinates,
        );
  const minorRings: Array<IRPath> =
    minorTicks === null
      ? []
      : minorTicks
          .filter(radius => Number.isFinite(radius) && radius > 0)
          .flatMap(radius => {
            const path = fixedRadiusPath(frame, radius);
            return path === null
              ? []
              : [
                  {
                    ...path,
                    style: { ...path.style, opacity: 0.08, ...axisGridStyleOf(minorGrid) },
                  },
                ];
          });

  const gridChildren = [...rings, ...minorRings];
  if (gridChildren.length === 0) return null;

  return {
    type: 'scope',
    ...guideScopeProps(guide, 'grid', context),
    children: gridChildren,
    defaults: {
      path: {
        style: { stroke: 'currentColor' },
      },
    },
  };
};

/** 下沉极坐标角向轴，沿 outerRadius 生成轴线、径向刻度、象限外展标签及可选辐条网格 */
const lowerAngularAxis = (
  guide: IRPlotAxisGuide,
  guideContext: PolarGuideContext,
  frame: PolarCoordinateFrame,
  provenance: ProvenanceContext | undefined,
): LoweredGuide => {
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
  const tickLength = axisTickLengthOf(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;

  // ---- 轴层 ----
  const axisLineStyle = axisLineStyleOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);
  const tickPath =
    tickLineStyle === false
      ? null
      : segmentsToPath(
          ticks.values.map(value => {
            const theta = scale.coordinate(value);
            return [
              finitePolarPoint(frame.center, theta, outer),
              finitePolarPoint(frame.center, theta, Math.max(0, outer + radialSign * tickLength)),
            ];
          }),
          tickLineStyle,
        );
  const tickShapeNodes = shapeTickEnabled
    ? axisTickShapeNodesOf(
        guide,
        ticks.values.map(value => {
          const theta = scale.coordinate(value);
          const point = finitePolarPoint(frame.center, theta, outer);
          const radians = theta * DEG_TO_RAD;

          return {
            point,
            normal: [Math.cos(radians) * radialSign, Math.sin(radians) * radialSign],
            tangent: [-Math.sin(radians), Math.cos(radians)],
          };
        }),
      )
    : [];
  const fixedRadiusAxis = axisLineStyle === false ? null : fixedRadiusPath(frame, outer);

  const axisChildren: Array<IRPath | IRNode> =
    axisLineStyle === false || fixedRadiusAxis === null
      ? []
      : [{ ...fixedRadiusAxis, style: { ...fixedRadiusAxis.style, ...axisLineStyle } }];
  if (tickPath) axisChildren.push(tickPath);
  axisChildren.push(...tickShapeNodes);

  const [angleRangeStart, angleRangeEnd] = scale.range();
  const frameAngularSign = frame.endAngle >= frame.startAngle ? 1 : -1;
  const isAngularReversed =
    angleRangeStart !== angleRangeEnd && (angleRangeEnd >= angleRangeStart ? 1 : -1) !== frameAngularSign;
  const [angleStart, angleEnd] = isAngularReversed
    ? [frame.endAngle, frame.startAngle]
    : [frame.startAngle, frame.endAngle];
  const tangentSign = angleEnd >= angleStart ? 1 : -1;
  const labels: Array<IRNode> = showLabels
    ? (() => {
        const tickTangents: Array<Vector2> = [];
        const nodes = ticks.values.map((value, index): IRNode => {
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
            type: 'node',
            position: labelLayout.position,
            text,
            ...guideTextSourceProps(
              { ...tickLabelStyle, textAlign: tickLabelStyle.textAlign ?? labelLayout.align },
              fontSize,
            ),
          };
        });

        return layoutTickLabelNodes(guide, nodes, {
          fontSize,
          textMeasurer: measure,
          mode: 'generic',
          axis: 'both',
          tickTangents,
        });
      })()
    : [];

  const title = axisTitleOf(guide);
  if (title !== null) {
    const placementRatio = axisTitlePlacementRatioOf(title.placement);
    const titleAngle = angleStart + (angleEnd - angleStart) * placementRatio;
    const titleRadians = titleAngle * DEG_TO_RAD;
    const axisTangent: Vector2 = [-Math.sin(titleRadians) * tangentSign, Math.cos(titleRadians) * tangentSign];
    const axisNormal: Vector2 = [Math.cos(titleRadians) * radialSign, Math.sin(titleRadians) * radialSign];
    const rotate = axisTitleRotateOf(title, undefined, axisTangent);
    const titleStyle = axisTitleTextStyleOf(title, axisTangent);
    const titleSize =
      title.text === undefined
        ? { width: 0, height: 0 }
        : rotatedBoxSizeOf(measure(guideTextMeasurementOf(title.text, titleStyle, fontSize)), rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...labels.map(node => {
        const size = rotatedLabelSizeOf(node, fontSize, node.rotate ?? 0, measure);
        return Math.abs(axisNormal[0]) * size.width + Math.abs(axisNormal[1]) * size.height;
      }),
    );
    const titleOffset =
      tickLength +
      tickLabelGap +
      labelBand +
      (title.padding ?? labelGap) +
      (Math.abs(axisNormal[0]) * titleSize.width + Math.abs(axisNormal[1]) * titleSize.height) / 2;
    const basePosition = finitePolarPoint(frame.center, titleAngle, Math.max(0, outer + radialSign * titleOffset));
    labels.push({
      type: 'node',
      position: shiftedAxisTitlePosition(basePosition, axisTangent, axisNormal, title.shift),
      text: title.text,
      ...guideTextSourceProps(titleStyle, fontSize),
      ...(rotate !== undefined ? { rotate } : {}),
    });
  }

  const axisLayer: IRScope = {
    type: 'scope',
    ...guideScopeProps(guide, 'axis', provenance),
    children: [...axisChildren, ...labels],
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

  // ---- 网格层（开启 grid 时每角向刻度生成一条内外边界间的投影辐条）----
  const gridLayer = lowerPolarAngularGrid({
    guide,
    frame,
    ticks,
    tickResolvers: guideContext.tickResolvers,
    context: provenance,
  });

  return { gridLayer, axisLayer };
};

/** 下沉极坐标径向轴，沿 startAngle 复用映射投影生成轴线、垂直刻度、标签及可选同心网格 */
const lowerRadialAxis = (
  guide: IRPlotAxisGuide,
  guideContext: PolarGuideContext,
  frame: PolarCoordinateFrame,
  provenance: ProvenanceContext | undefined,
): LoweredGuide => {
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
  const tickLength = axisTickLengthOf(guide);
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

  // ---- 轴层 ----
  const axisLineStyle = axisLineStyleOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);
  const axisLinePath =
    axisLineStyle === false
      ? null
      : segmentsToPath([[projectRadius(frame.innerRadius), projectRadius(frame.outerRadius)]], axisLineStyle);
  const tickPath =
    tickLineStyle === false
      ? null
      : segmentsToPath(
          ticks.values.map(value => {
            const radius = scale.coordinate(value);
            const point = projectRadius(radius);
            return [point, [point[0] + outwardNormal[0] * tickLength, point[1] + outwardNormal[1] * tickLength]];
          }),
          tickLineStyle,
        );
  const tickShapeNodes = shapeTickEnabled
    ? axisTickShapeNodesOf(
        guide,
        ticks.values.map(value => {
          const radius = scale.coordinate(value);
          const point = projectRadius(radius);

          return {
            point,
            normal: outwardNormal,
            tangent: axisTangent,
          };
        }),
      )
    : [];

  const labels: Array<IRNode> = showLabels
    ? layoutTickLabelNodes(
        guide,
        ticks.values.map((value, index): IRNode => {
          const radius = scale.coordinate(value);
          const point = projectRadius(radius);
          const text = ticks.labels[index];

          // 标签在刻度外侧（与刻度同侧、沿 outwardNormal），偏移 = 刻度长 + gap + 半字高
          const size = measure(guideTextMeasurementOf(text, tickLabelStyle, fontSize));
          const offset =
            tickLength +
            tickLabelGap +
            (Math.abs(outwardNormal[0]) * size.width + Math.abs(outwardNormal[1]) * size.height) / 2;
          const position: Position = [point[0] + outwardNormal[0] * offset, point[1] + outwardNormal[1] * offset];

          return { type: 'node', position, text, ...guideTextSourceProps(tickLabelStyle, fontSize) };
        }),
        { fontSize, textMeasurer: measure, mode: 'generic', axis: 'both', axisTangent },
      )
    : [];

  const title = axisTitleOf(guide);
  if (title !== null) {
    const [radiusRangeStart, radiusRangeEnd] = scale.range();
    const isRadialReversed = radiusRangeStart > radiusRangeEnd;
    const [radiusStart, radiusEnd] = isRadialReversed
      ? [frame.outerRadius, frame.innerRadius]
      : [frame.innerRadius, frame.outerRadius];
    const radialDirectionSign = isRadialReversed ? -1 : 1;
    const directedAxisTangent: Vector2 = [axisTangent[0] * radialDirectionSign, axisTangent[1] * radialDirectionSign];
    const placementRatio = axisTitlePlacementRatioOf(title.placement);
    const titleRadius = radiusStart + (radiusEnd - radiusStart) * placementRatio;
    const titlePoint = projectRadius(titleRadius);
    const axisNormal: Vector2 = outwardNormal;
    const rotate = axisTitleRotateOf(title, undefined, axisTangent);
    const titleStyle = axisTitleTextStyleOf(title, directedAxisTangent);
    const titleSize =
      title.text === undefined
        ? { width: 0, height: 0 }
        : rotatedBoxSizeOf(measure(guideTextMeasurementOf(title.text, titleStyle, fontSize)), rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...labels.map(node => {
        const size = rotatedLabelSizeOf(node, fontSize, node.rotate ?? 0, measure);
        return Math.abs(axisNormal[0]) * size.width + Math.abs(axisNormal[1]) * size.height;
      }),
    );
    const offset =
      tickLength +
      tickLabelGap +
      labelBand +
      (title.padding ?? labelGap) +
      (Math.abs(axisNormal[0]) * titleSize.width + Math.abs(axisNormal[1]) * titleSize.height) / 2;
    const basePosition: Position = [titlePoint[0] + axisNormal[0] * offset, titlePoint[1] + axisNormal[1] * offset];
    labels.push({
      type: 'node',
      position: shiftedAxisTitlePosition(basePosition, directedAxisTangent, axisNormal, title.shift),
      text: title.text,
      ...guideTextSourceProps(titleStyle, fontSize),
      ...(rotate !== undefined ? { rotate } : {}),
    });
  }

  const axisChildren: Array<IRPath | IRNode> = [
    ...([axisLinePath, tickPath].filter(Boolean) as Array<IRPath>),
    ...tickShapeNodes,
    ...labels,
  ];
  const axisLayer: IRScope | null =
    axisChildren.length > 0
      ? {
          type: 'scope',
          ...guideScopeProps(guide, 'axis', provenance),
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
        }
      : null;

  // ---- 网格层（grid:true → 每径向刻度一个同心圆环）----
  const gridLayer = lowerPolarRadialGrid({
    guide,
    frame,
    ticks,
    tickResolvers: guideContext.tickResolvers,
    context: provenance,
  });

  return { gridLayer, axisLayer };
};

/** 校验并下沉极坐标角向或径向坐标轴（拦截仅笛卡尔支持的 placement / crossing / endpoint） */
export const lowerPolarGuide = (
  guide: IRPlotAxisGuide,
  guideContext: PolarGuideContext,
  frame: PolarCoordinateFrame,
  provenance: ProvenanceContext | undefined,
): LoweredGuide => {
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
    ? lowerAngularAxis(guide, guideContext, frame, provenance)
    : lowerRadialAxis(guide, guideContext, frame, provenance);
};
