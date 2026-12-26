import type { Position } from '@retikz/math';

import type { CoordinateFrame, InputMarkInstance } from '../../../contract';
import { expandMarkInstances, formatMarkInstanceKey, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { assertFixedRolesMapped, mapMarkRoles, projectRoleAnchor, readRoleValues } from '../../../providers';
import type { IRPlotPointMark } from '../../../schemas';
import { MarkOrientationKind } from '../../../schemas';
import { isDimensionRole } from '../../../shared';
import type { CompiledPointItem, CompiledPointMark, MarkCompileContext } from './types';

/** 编译点图元：前置校验定向能力、投影与一次性应用 `(dx, dy)` 偏移并保留 `mappedRoles`（不提前调用 `tangentAt`） */
export const compilePointMark = (
  mark: IRPlotPointMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  ctx?: MarkCompileContext,
): CompiledPointMark | null => {
  const orientation = mark.properties?.orientation;
  const orientationRole =
    orientation?.kind === MarkOrientationKind.Coordinate && isDimensionRole(orientation.role)
      ? orientation.role
      : undefined;
  if (orientation?.kind === MarkOrientationKind.Coordinate) {
    if (orientationRole === undefined || !frame.roles.includes(orientationRole)) {
      throw new RetikzPlotError(
        `PointMark orientation role "${orientation.role}" is not supported by coordinate "${frame.type}"`,
      );
    }
    if (!frame.tangentAt || !frame.mapRoles || !frame.projectMappedRoles) {
      throw new RetikzPlotError(
        `PointMark orientation role "${orientation.role}" requires tangentAt and mapped-role projection on coordinate "${frame.type}"`,
      );
    }
  }

  const dx = mark.properties?.dx ?? 0;
  const dy = mark.properties?.dy ?? 0;
  const diagnostics = ctx?.diagnostics;
  const rowOffset = ctx?.rowIndexOffset ?? 0;
  const items: Array<CompiledPointItem> = [];

  for (const instance of expandMarkInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;
    const key = formatMarkInstanceKey(instance);

    const point = ctx?.positions ? ctx.positions.positionFor(key) : projectRoleAnchor(mark, row, frame);
    if (!point) {
      if (instance.kind === 'single') throw new RetikzPlotError('Point requires a valid coordinate projection');
      assertFixedRolesMapped(mark, frame);
      if (diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
        diagnostics.report({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'position',
          row,
          rowIndex: occurrenceIndex,
          message: 'Point position field value is missing or unmappable; datum skipped',
        });
      }
      continue;
    }

    const position: Position = dx === 0 && dy === 0 ? [point[0], point[1]] : [point[0] + dx, point[1] + dy];
    const mappedRoles =
      orientationRole !== undefined
        ? ctx?.positions
          ? ctx.positions.targetFor(key)?.mappedRoles
          : mapMarkRoles(mark, readRoleValues(mark, row, frame), frame)
        : undefined;

    items.push({
      instance,
      key,
      ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
      position,
      ...(mappedRoles !== undefined ? { mappedRoles } : {}),
    });
  }

  if (items.length === 0) return null;

  return {
    kind: 'point',
    mark,
    markIndex: ctx?.markIndex ?? 0,
    frame,
    ...(orientationRole === undefined ? {} : { orientationRole }),
    items,
  };
};
