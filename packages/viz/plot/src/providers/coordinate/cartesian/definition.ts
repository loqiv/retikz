import type { PathCommand } from '@retikz/core';

import type { AnyCoordinateDefinition, CoordinateGridProjectionContext } from '../../../contract';
import { defineCoordinate } from '../../../contract';
import { BuiltinPlotCoordinate, Cartesian1DSchema, Cartesian2DSchema } from '../../../schemas';
import { buildCartesian1DAxisGeometry, buildCartesianAxisGeometry } from './axis';
import { createCartesian1DCoordinate, createCartesianCoordinate } from './frame';
import { cartesianGuideFrameOf, layoutCartesian1DCoordinate, layoutCartesian2DCoordinate } from './layout';

const cartesian2DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Cartesian2D,
  domainPadding: { roles: ['x', 'y'], screenAxes: { x: 'x', y: 'y' } },
  schema: Cartesian2DSchema,
  roles: ['x', 'y'],
  layout: (_coordinate, ctx) => layoutCartesian2DCoordinate(ctx),
  createFrame: (_coordinate, _layout, ctx) => createCartesianCoordinate(ctx.scales.x!, ctx.scales.y!),
  guides: {
    projectAxis: (_coordinate, frame, layout, { axis, logicalRanges, roleRanges }) => {
      const plotArea = cartesianGuideFrameOf(logicalRanges, roleRanges, layout.plotArea);
      return buildCartesianAxisGeometry(axis.guide, plotArea, frame.roles.x.scale!, frame.roles.y!.scale!);
    },
    projectGridLine: (
      _coordinate,
      _frame,
      layout,
      { role, mappedValue, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (!Number.isFinite(mappedValue)) return null;
      const guideFrame = cartesianGuideFrameOf(logicalRanges, roleRanges, layout.plotArea);
      if (role === 'x') {
        return [
          { kind: 'move', to: [mappedValue, guideFrame.y] },
          { kind: 'line', to: [mappedValue, guideFrame.y + guideFrame.height] },
        ];
      }
      if (role === 'y') {
        return [
          { kind: 'move', to: [guideFrame.x, mappedValue] },
          { kind: 'line', to: [guideFrame.x + guideFrame.width, mappedValue] },
        ];
      }
      return null;
    },
  },
});

const cartesian1DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Cartesian1D,
  schema: Cartesian1DSchema,
  roles: ['x'],
  domainPadding: { roles: ['x'], screenAxes: { x: 'x' } },
  layout: (coordinate, ctx) => layoutCartesian1DCoordinate(coordinate.direction, ctx),
  createFrame: (_coordinate, layout, ctx) => createCartesian1DCoordinate(ctx.scales.x!, layout.angle, layout.origin),
  guides: {
    projectAxis: (_coordinate, frame, layout, { axis, logicalRanges, roleRanges }) =>
      buildCartesian1DAxisGeometry(
        axis.guide,
        layout.origin,
        layout.angle,
        roleRanges?.x ?? logicalRanges.x ?? frame.roles.x.scale!.range,
      ),
    projectGridLine: null,
  },
});

/** 笛卡尔内置坐标系 definitions */
export const CARTESIAN_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  cartesian2DCoordinateDefinition,
  cartesian1DCoordinateDefinition,
];
