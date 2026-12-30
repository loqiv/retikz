import type { Position } from '@retikz/math';

import type { CoordinateFrame } from '../../../contract';
import { PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { InputMarkInstance } from '../../../providers';
import { expandMarkInstances, formatMarkInstanceKey, mapMarkRoles, readRoleValues } from '../../../providers';
import { assertFixedRolesMapped, projectRoleAnchor } from '../../../resolve';
import type { IRPlotPointMark } from '../../../schemas';
import { isDimensionRole } from '../../../shared';
import type { CompiledPointItem, CompiledPointMark, MarkCompileContext } from './types';

/** 编译点图元：前置校验定向能力、投影与一次性应用 `(dx, dy)` 偏移并保留 `mappedValues`（不提前调用 `tangentAt`） */
export const compilePointMark = (
  mark: IRPlotPointMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  ctx?: MarkCompileContext,
): CompiledPointMark | null => {
  const orientation = mark.properties?.orientation;
  const coordinateOrientation = typeof orientation === 'object' ? orientation : undefined;
  const orientationRole =
    coordinateOrientation !== undefined && isDimensionRole(coordinateOrientation.role)
      ? coordinateOrientation.role
      : undefined;
  if (coordinateOrientation !== undefined) {
    const roleCapability = orientationRole !== undefined ? frame.roles[orientationRole] : undefined;
    if (orientationRole === undefined || roleCapability === undefined) {
      throw new RetikzPlotError(
        `PointMark orientation role "${coordinateOrientation.role}" is not supported by coordinate "${frame.type}"`,
      );
    }
    if (!roleCapability.tangentAt) {
      throw new RetikzPlotError(
        `PointMark orientation role "${coordinateOrientation.role}" requires frame.roles.${coordinateOrientation.role}.tangentAt on coordinate "${frame.type}"`,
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

    let point: Position | null;
    let mappedValues: ReadonlyArray<number> | null | undefined;
    if (ctx?.positions) {
      point = ctx.positions.positionFor(key);
      if (orientationRole !== undefined) mappedValues = ctx.positions.targetFor(key)?.mappedValues;
    } else if (orientationRole !== undefined) {
      mappedValues = mapMarkRoles(mark, readRoleValues(mark, row, frame), frame);
      point = mappedValues === null ? null : frame.projectPoint(mappedValues);
    } else {
      point = projectRoleAnchor(mark, row, frame);
    }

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

    items.push({
      instance,
      key,
      ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
      position,
      ...(mappedValues !== undefined ? { mappedValues } : {}),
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
