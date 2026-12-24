import type { IRScope } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import type { CoordinateFrame, DimensionRole, ProvenanceContext } from '../../contract';
import { isDimensionRole } from '../../contract';
import {
  assertUniqueAxisPlacement,
  createPolarCoordinate,
  isCartesianCoordinateFrame,
  isPolar1DCoordinateFrame,
  isPolarCoordinateFrame,
} from '../../providers';
import { hasCustomExtentAxisTicksForRole, resolveGuideTicks, sampleVisibleGuideTicks } from '../../resolve';
import { BuiltinPlotCoordinate, PolarInterpolation } from '../../schemas';
import type { IRPlotAxisGuide, IRPlotMark } from '../../schemas';
import { lowerCartesianGrid, lowerPolarAngularGrid, lowerPolarRadialGrid } from '../guide';

type InputFrameGridLowering = Readonly<{
  frame: CoordinateFrame;
  gridGuides: ReadonlyArray<IRPlotAxisGuide>;
  provenance: ProvenanceContext | undefined;
  guideRoleRangeOverrides?: Partial<Record<DimensionRole, readonly [number, number]>>;
  hasPlacementOverride?: boolean;
  marks: ReadonlyArray<IRPlotMark>;
}>;

/** 在已有坐标帧上直接下沉网格图层，避免重跑完整坐标帧解析；需回退完整解析时返回 undefined */
export const lowerFrameGridLayers = ({
  frame,
  gridGuides,
  provenance,
  guideRoleRangeOverrides,
  hasPlacementOverride = false,
  marks,
}: InputFrameGridLowering): Array<IRScope> | undefined => {
  if (gridGuides.length === 0) return [];
  if (frame.type === BuiltinPlotCoordinate.Cartesian1D) return [];
  if (hasPlacementOverride) return undefined;

  if (isPolar1DCoordinateFrame(frame)) {
    assertUniqueAxisPlacement(gridGuides, dimension => (dimension === 'x' ? 'angular' : dimension));
    const layers: Array<IRScope> = [];
    for (const guide of gridGuides) {
      if (guide.dimension !== 'x') return undefined;
      const scale = frame.primary;
      const candidateTicks = resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
      const visibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));
      const skeletonAngles = visibleTicks.values
        .map(value => scale.coordinate(value))
        .filter((angle): angle is number => Number.isFinite(angle));
      const guidePolarCoordinate = createPolarCoordinate({
        center: frame.center,
        innerRadius: 0,
        outerRadius: frame.radius,
        startAngle: frame.startAngle,
        endAngle: frame.endAngle,
        interpolation: frame.continuousAngle ? PolarInterpolation.Polar : PolarInterpolation.Chord,
        angularSkeleton: skeletonAngles,
        primary: scale,
        secondary: scale,
      });
      const layer = lowerPolarAngularGrid(guide, guidePolarCoordinate, visibleTicks, provenance);
      if (layer !== null) layers.push(layer);
    }
    return layers;
  }

  if (
    gridGuides.some(
      guide => isDimensionRole(guide.dimension) && hasCustomExtentAxisTicksForRole(marks, guide.dimension),
    )
  )
    return undefined;

  if (isCartesianCoordinateFrame(frame)) {
    assertUniqueAxisPlacement(gridGuides);
    const xScale = frame.roleScales.x;
    const yScale = frame.roleScales.y;
    if (xScale === undefined || yScale === undefined) return undefined;

    const [x0, x1] = guideRoleRangeOverrides?.x ?? xScale.range();
    const [y0, y1] = guideRoleRangeOverrides?.y ?? yScale.range();
    const guideFrame: BoundsRect = {
      x: Math.min(x0, x1),
      y: Math.min(y0, y1),
      width: Math.abs(x1 - x0),
      height: Math.abs(y1 - y0),
    };
    const layers: Array<IRScope> = [];
    for (const guide of gridGuides) {
      if (guide.dimension !== 'x' && guide.dimension !== 'y') return undefined;
      const isX = guide.dimension === 'x';
      const scale = isX ? xScale : yScale;
      const candidateTicks = resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
      const visibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));
      const layer = lowerCartesianGrid({
        guide,
        plotArea: guideFrame,
        isX,
        project: scale,
        ticks: visibleTicks,
        context: provenance,
      });
      if (layer !== null) layers.push(layer);
    }
    return layers;
  }

  if (isPolarCoordinateFrame(frame)) {
    assertUniqueAxisPlacement(gridGuides, dimension =>
      dimension === 'x' ? 'angular' : dimension === 'y' ? 'radial' : dimension,
    );
    const layers: Array<IRScope> = [];
    for (const guide of gridGuides) {
      if (guide.dimension !== 'x' && guide.dimension !== 'y') return undefined;
      const isAngular = guide.dimension === 'x';
      const scale = isAngular ? frame.primary : frame.secondary;
      const candidateTicks = resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
      const visibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));
      const layer = isAngular
        ? lowerPolarAngularGrid(guide, frame, visibleTicks, provenance)
        : lowerPolarRadialGrid(guide, frame, visibleTicks, provenance);
      if (layer !== null) layers.push(layer);
    }
    return layers;
  }

  return undefined;
};
