import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type {
  AnyAdjustmentDefinition,
  CoordinateFrame,
  MappedMarkAdjustmentTarget,
  MappedRoleValue,
  MarkChannels,
  ProjectedMarkAdjustmentTarget,
} from '../../../contract';
import { coordinateRoleNames, extractCoordinateRoleScales } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { AnyMarkDefinition } from '../../../providers';
import { mapMarkRoles } from '../../../providers';
import type { MarkPositionResolution } from '../../../resolve';
import { resolveAdjustmentOperation, resolveMarkInstances } from '../../../resolve';
import type { IRPlotMark, IRPlotMarkPlacement } from '../../../schemas';

const assertFiniteVector = (stage: string, value: unknown, expectedLength: number): void => {
  if (!Array.isArray(value) || value.length !== expectedLength) {
    throw new RetikzPlotError(`plot: ${stage} must return finite values with stable dimensions`);
  }
  for (let index = 0; index < expectedLength; index += 1) {
    if (!Object.hasOwn(value, index) || typeof value[index] !== 'number' || !Number.isFinite(value[index])) {
      throw new RetikzPlotError(`plot: ${stage} must return finite values with stable dimensions`);
    }
  }
};

const assertAdjustedVectors = (
  stage: string,
  before: ReadonlyArray<ReadonlyArray<number> | null>,
  after: ReadonlyArray<ReadonlyArray<number> | null>,
): void => {
  if (!Array.isArray(after) || after.length !== before.length) {
    throw new RetikzPlotError(`plot: ${stage} must preserve placement target count`);
  }

  for (let index = 0; index < before.length; index += 1) {
    if (!Object.hasOwn(after, index)) {
      throw new RetikzPlotError(`plot: ${stage} must preserve placement target order and count`);
    }

    const previous = before[index];
    const next = after[index];
    if (next === undefined) {
      throw new RetikzPlotError(`plot: ${stage} must return finite values with stable dimensions`);
    }
    if ((previous === null) !== (next === null)) {
      throw new RetikzPlotError(`plot: ${stage} must preserve null placement targets`);
    }

    if (next !== null) {
      assertFiniteVector(stage, next, previous!.length);
    }
  }
};

/** Mark placement 管线（执行与 containment 测量）共享的图元解析句柄 */
export type MarkPlacementResolution = Readonly<{
  definition: AnyMarkDefinition;
  operation: IRPlotMark;
}>;

/** Mark placement 管线共享的坐标系、通道与注册表上下文 */
export type MarkPlacementContext = Readonly<{
  frame: CoordinateFrame;
  channels: MarkChannels;
  dimensions: { width: number; height: number };
  registry: ReadonlyMap<string, AnyAdjustmentDefinition>;
}>;

/** 执行单个 Mark 的完整 Placement 管线 */
export const executeMarkPlacement = (
  resolution: MarkPlacementResolution,
  rows: Array<DataRecord>,
  { frame, channels, dimensions, registry }: MarkPlacementContext,
): MarkPositionResolution | undefined => {
  const placement = (resolution.operation.properties as { placement?: IRPlotMarkPlacement } | undefined)?.placement;
  if (placement === undefined) return undefined;

  const capability = resolution.definition.placement;
  if (capability === undefined) {
    throw new RetikzPlotError(`plot: mark type "${resolution.operation.type}" does not support position adjustments`);
  }

  const roles = coordinateRoleNames(frame.roles);
  const roleScales = extractCoordinateRoleScales(frame.roles);
  if (roleScales.x === undefined && roleScales.y === undefined && roleScales.z === undefined) {
    throw new RetikzPlotError(
      `plot: coordinate type "${frame.type}" does not expose frame.roles.<role>.scale for position adjustments`,
    );
  }

  const rawTargets = capability.targets(
    resolution.operation as never,
    resolveMarkInstances(resolution.operation, rows),
    frame,
  );
  const keys = new Set<string>();
  let mappedTargets: Array<MappedMarkAdjustmentTarget> = rawTargets.map(target => {
    if (keys.has(target.key)) {
      throw new RetikzPlotError(`plot: mark placement target key "${target.key}" is duplicated`);
    }

    keys.add(target.key);
    if (target.roleValues.length !== roles.length) {
      throw new RetikzPlotError('plot: mark placement target role count must match coordinate frame roles');
    }

    return { ...target, mappedValues: mapMarkRoles(resolution.operation, target.roleValues, frame) };
  });
  const resolvedEntries = placement.adjustments.map(raw => resolveAdjustmentOperation(raw, registry));

  for (const { definition, operation } of resolvedEntries) {
    if (definition.space !== 'role') continue;

    let output: ReadonlyArray<ReadonlyArray<MappedRoleValue> | null>;

    try {
      output = definition.adjust(operation as never, {
        roles,
        roleScales,
        targets: mappedTargets,
        ...dimensions,
      });
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: role-space position adjustment "${operation.kind}" failed`, { cause });
    }

    assertAdjustedVectors(
      `role-space position adjustment "${operation.kind}"`,
      mappedTargets.map(target => target.mappedValues),
      output,
    );
    mappedTargets = mappedTargets.map((target, index) => ({ ...target, mappedValues: output[index] }));
  }

  let projectedTargets: Array<ProjectedMarkAdjustmentTarget> = mappedTargets.map(target => ({
    ...target,
    position: target.mappedValues === null ? null : frame.projectPoint(target.mappedValues),
  }));

  for (const { definition, operation } of resolvedEntries) {
    if (definition.space !== 'screen') continue;

    let output: ReadonlyArray<Position | null>;

    try {
      output = definition.adjust(operation as never, {
        roles,
        targets: projectedTargets,
        channels,
        ...dimensions,
      });
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: screen-space position adjustment "${operation.kind}" failed`, { cause });
    }

    assertAdjustedVectors(
      `screen-space position adjustment "${operation.kind}"`,
      projectedTargets.map(target => target.position),
      output,
    );
    projectedTargets = projectedTargets.map((target, index) => ({ ...target, position: output[index] }));
  }

  const targetByKey = new Map(projectedTargets.map(target => [target.key, target] as const));

  return {
    targets: projectedTargets,
    positionFor: key => targetByKey.get(key)?.position ?? null,
    targetFor: key => targetByKey.get(key),
  };
};
