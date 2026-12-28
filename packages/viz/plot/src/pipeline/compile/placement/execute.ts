import type { DataRecord } from '@retikz/data';

import type {
  AnyPositionAdjustmentDefinition,
  CoordinateFrame,
  MappedMarkAdjustmentTarget,
  MarkChannels,
  MarkPositionResolution,
  ProjectedMarkAdjustmentTarget,
  RolePositionAdjustmentResultTarget,
  ScreenPositionAdjustmentResultTarget,
} from '../../../contract';
import { coordinateRoleNames, extractCoordinateRoleScales } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { AnyMarkDefinition } from '../../../providers';
import { mapMarkRoles } from '../../../providers';
import { bindPositionAdjustments, resolveMarkInstances } from '../../../resolve';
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

const assertKeysAndNulls = <T extends { key: string }>(
  stage: string,
  before: ReadonlyArray<{ key: string; value: ReadonlyArray<number> | null }>,
  after: ReadonlyArray<T>,
  valueOf: (target: T) => ReadonlyArray<number> | null | undefined,
): void => {
  if (!Array.isArray(after) || after.length !== before.length) {
    throw new RetikzPlotError(`plot: ${stage} must preserve placement target count`);
  }

  for (let index = 0; index < before.length; index += 1) {
    const previous = before[index];
    if (!Object.hasOwn(after, index)) {
      throw new RetikzPlotError(`plot: ${stage} must preserve placement target order and keys`);
    }

    const next = after[index];
    if (typeof next !== 'object' || next === null || next.key !== previous.key) {
      throw new RetikzPlotError(`plot: ${stage} must preserve placement target order and keys`);
    }

    const value = valueOf(next);
    if (value === undefined) {
      throw new RetikzPlotError(`plot: ${stage} must return finite values with stable dimensions`);
    }
    if ((previous.value === null) !== (value === null)) {
      throw new RetikzPlotError(`plot: ${stage} must preserve null placement targets`);
    }

    if (value !== null) {
      assertFiniteVector(stage, value, previous.value!.length);
    }
  }
};

/** 执行单个 Mark 的完整 Placement 管线 */
export const executeMarkPlacement = (
  resolution: { definition: AnyMarkDefinition; operation: IRPlotMark },
  rows: Array<DataRecord>,
  {
    frame,
    channels,
    dimensions,
    registry,
  }: {
    frame: CoordinateFrame;
    channels: MarkChannels;
    dimensions: { width: number; height: number };
    registry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>;
  },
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
  const boundEntries = bindPositionAdjustments(placement.adjustments, roles, registry);

  for (const entry of boundEntries) {
    if (entry.space !== 'role') continue;

    let output: ReadonlyArray<RolePositionAdjustmentResultTarget>;

    try {
      output = entry.bound.adjust({
        roles,
        roleScales,
        targets: mappedTargets,
        ...dimensions,
      });
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: role-space position adjustment "${entry.kind}" failed`, { cause });
    }

    assertKeysAndNulls(
      `role-space position adjustment "${entry.kind}"`,
      mappedTargets.map(target => ({ key: target.key, value: target.mappedValues })),
      output,
      target => target.mappedValues,
    );
    mappedTargets = mappedTargets.map((target, index) => ({ ...target, mappedValues: output[index].mappedValues }));
  }

  let projectedTargets: Array<ProjectedMarkAdjustmentTarget> = mappedTargets.map(target => ({
    ...target,
    position: target.mappedValues === null ? null : frame.projectPoint(target.mappedValues),
  }));

  for (const entry of boundEntries) {
    if (entry.space !== 'screen') continue;

    let output: ReadonlyArray<ScreenPositionAdjustmentResultTarget>;

    try {
      output = entry.bound.adjust({
        roles,
        targets: projectedTargets,
        channels,
        ...dimensions,
      });
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: screen-space position adjustment "${entry.kind}" failed`, { cause });
    }

    assertKeysAndNulls(
      `screen-space position adjustment "${entry.kind}"`,
      projectedTargets.map(target => ({ key: target.key, value: target.position })),
      output,
      target => target.position,
    );
    projectedTargets = projectedTargets.map((target, index) => ({ ...target, position: output[index].position }));
  }

  const targetByKey = new Map(projectedTargets.map(target => [target.key, target] as const));

  return {
    targets: projectedTargets,
    positionFor: key => targetByKey.get(key)?.position ?? null,
    targetFor: key => targetByKey.get(key),
  };
};
