import type { IRStrokeWidth, ResolvedThemeTokens } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type {
  AnyPositionAdjustmentDefinition,
  CoordinateFrame,
  MappedMarkAdjustmentTarget,
  MarkChannels,
} from '../../../contract';
import { coordinateRoleNames, extractCoordinateRoleScales } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { AnyMarkDefinition } from '../../../providers';
import { mapMarkRoles } from '../../../providers';
import { resolveMarkInstances, resolvePlotStrokeWidth, resolvePositionAdjustmentOperation } from '../../../resolve';
import type { IRPlotMark, IRPlotMarkPlacement } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { isDimensionRole } from '../../../shared';

/** 单个 Mark 对各 role 提出的最终 range inset */
type MarkPlacementRangeOverrides = Partial<Record<DimensionRole, NumericRange>>;

/** 在最终 Mark 编译前仅基于 `measure` 解析 role-space containment 并提议收窄后的 role ranges，不执行 `adjust` */
export const calculateMarkPlacementRangeOverrides = (
  resolution: { definition: AnyMarkDefinition; operation: IRPlotMark },
  rows: Array<DataRecord>,
  {
    frame,
    channels,
    dimensions,
    registry,
    themeTokens,
  }: {
    frame: CoordinateFrame;
    channels: MarkChannels;
    dimensions: { width: number; height: number };
    registry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>;
    themeTokens?: ResolvedThemeTokens;
  },
  {
    boundaryRanges,
    protectedRoles = [],
  }: {
    boundaryRanges?: Partial<Record<DimensionRole, NumericRange>>;
    protectedRoles?: ReadonlyArray<DimensionRole>;
  } = {},
): MarkPlacementRangeOverrides | undefined => {
  const assertEnvelopeExtent = (kind: string, role: string, extent: { lower: number; upper: number }): void => {
    if (!Number.isFinite(extent.lower) || extent.lower < 0 || !Number.isFinite(extent.upper) || extent.upper < 0) {
      throw new RetikzPlotError(
        `plot: position adjustment "${kind}" containment for role "${role}" must be finite and non-negative`,
      );
    }
  };

  const placement = (resolution.operation.properties as { placement?: IRPlotMarkPlacement } | undefined)?.placement;
  if (placement === undefined) return undefined;

  const roles = coordinateRoleNames(frame.roles);
  const resolvedEntries = placement.adjustments.map(raw => resolvePositionAdjustmentOperation(raw, registry));
  const contained = resolvedEntries.filter(
    (
      entry,
    ): entry is {
      definition: Extract<AnyPositionAdjustmentDefinition, { space: 'role' }> & {
        measure: NonNullable<Extract<AnyPositionAdjustmentDefinition, { space: 'role' }>['measure']>;
      };
      operation: typeof entry.operation;
    } => entry.definition.space === 'role' && entry.definition.measure !== undefined,
  );
  if (contained.length === 0) return undefined;

  const capability = resolution.definition.placement;
  if (capability === undefined || capability.normalExtent === undefined) {
    throw new RetikzPlotError(
      `plot: mark type "${resolution.operation.type}" cannot provide glyph extent for position adjustment containment`,
    );
  }

  const roleScales = extractCoordinateRoleScales(frame.roles);
  if (roleScales.x === undefined && roleScales.y === undefined && roleScales.z === undefined) {
    throw new RetikzPlotError(
      `plot: coordinate type "${frame.type}" cannot measure position adjustment containment without frame.roles.<role>.scale`,
    );
  }

  const targets: Array<MappedMarkAdjustmentTarget> = capability
    .targets(resolution.operation as never, resolveMarkInstances(resolution.operation, rows), frame)
    .map(target => ({ ...target, mappedValues: mapMarkRoles(resolution.operation, target.roleValues, frame) }));
  const envelopeByRole = new Map<DimensionRole, { lower: number; upper: number }>();

  for (const { definition, operation } of contained) {
    const kind = operation.kind;
    let rawEnvelope: unknown;

    try {
      rawEnvelope = definition.measure(operation as never, {
        roles,
        roleScales,
        targets,
        ...dimensions,
      });
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;

      throw new RetikzPlotError(`plot: position adjustment "${kind}" containment failed`, {
        cause,
      });
    }

    if (typeof rawEnvelope !== 'object' || rawEnvelope === null || Array.isArray(rawEnvelope)) {
      throw new RetikzPlotError(`plot: position adjustment "${kind}" returned an invalid containment envelope`);
    }

    const envelope = rawEnvelope as Record<string, { lower: number; upper: number } | undefined>;
    for (const [role, extent] of Object.entries(envelope)) {
      if (extent === undefined) continue;
      if (!isDimensionRole(role)) {
        throw new RetikzPlotError(`plot: containment role "${role}" does not expose a position scale`);
      }

      assertEnvelopeExtent(kind, role, extent);
      const current = envelopeByRole.get(role) ?? { lower: 0, upper: 0 };
      envelopeByRole.set(role, { lower: current.lower + extent.lower, upper: current.upper + extent.upper });
    }
  }

  const overrides: MarkPlacementRangeOverrides = {};
  let hasOverride = false;
  const validTargets = targets.filter(
    (target): target is MappedMarkAdjustmentTarget & { mappedValues: ReadonlyArray<number> } =>
      target.mappedValues !== null,
  );

  for (const [role, adjustmentExtent] of envelopeByRole) {
    if (protectedRoles.includes(role)) continue;
    const roleCapability = frame.roles[role];
    if (roleCapability?.cyclic === true) continue;

    const roleIndex = role === 'x' ? 0 : role === 'y' ? 1 : 2;
    const scale = roleCapability?.scale;
    if (roleCapability === undefined || roleIndex >= roles.length || scale === undefined) {
      throw new RetikzPlotError(
        `plot: containment role "${role}" does not expose a position scale (frame.roles.${role}.scale)`,
      );
    }

    const boundaryNormalAt = roleCapability.boundaryNormalAt;
    const screenExtentToRoleUnits = roleCapability.screenExtentToRoleUnits;
    if (boundaryNormalAt === undefined || screenExtentToRoleUnits === undefined) {
      throw new RetikzPlotError(
        `plot: coordinate type "${frame.type}" cannot measure position adjustment containment without frame.roles.${role}.boundaryNormalAt and frame.roles.${role}.screenExtentToRoleUnits`,
      );
    }

    if (validTargets.length === 0) continue;

    const strokeWidthOf =
      themeTokens === undefined
        ? undefined
        : (value: IRStrokeWidth): number => resolvePlotStrokeWidth(value, themeTokens);

    let glyphExtent = 0;
    let observedLow = Number.POSITIVE_INFINITY;
    let observedHigh = Number.NEGATIVE_INFINITY;

    for (const target of validTargets) {
      const value = target.mappedValues[roleIndex];
      if (value < observedLow) observedLow = value;
      if (value > observedHigh) observedHigh = value;

      const normal = boundaryNormalAt(target.mappedValues);
      if (normal === null) {
        throw new RetikzPlotError(`plot: coordinate type "${frame.type}" cannot resolve role "${role}" normal`);
      }

      const screenExtent = capability.normalExtent(
        resolution.operation as never,
        target,
        normal,
        channels,
        strokeWidthOf,
      );
      if (screenExtent === undefined || !Number.isFinite(screenExtent) || screenExtent < 0) {
        throw new RetikzPlotError(
          `plot: mark type "${resolution.operation.type}" cannot provide a finite glyph extent for containment`,
        );
      }

      const roleExtent = screenExtentToRoleUnits(target.mappedValues, screenExtent);
      if (roleExtent === null || !Number.isFinite(roleExtent) || roleExtent < 0) {
        throw new RetikzPlotError(
          `plot: coordinate type "${frame.type}" cannot contain glyph extent ${screenExtent} on role "${role}" at target "${target.key}"`,
        );
      }

      glyphExtent = Math.max(glyphExtent, roleExtent);
    }

    const [rangeStart, rangeEnd] = scale.range;
    const [boundaryStart, boundaryEnd] = boundaryRanges?.[role] ?? [rangeStart, rangeEnd];
    const rangeLow = Math.min(rangeStart, rangeEnd);
    const rangeHigh = Math.max(rangeStart, rangeEnd);
    const boundaryLow = Math.min(boundaryStart, boundaryEnd);
    const boundaryHigh = Math.max(boundaryStart, boundaryEnd);
    const existingLower = Math.max(0, observedLow - boundaryLow);
    const existingUpper = Math.max(0, boundaryHigh - observedHigh);
    const lowerInset = Math.max(0, adjustmentExtent.lower + glyphExtent - existingLower);
    const upperInset = Math.max(0, adjustmentExtent.upper + glyphExtent - existingUpper);
    if (lowerInset + upperInset >= rangeHigh - rangeLow) {
      throw new RetikzPlotError(
        `plot: position adjustment containment for role "${role}" leaves no drawable scale range`,
      );
    }

    const low = rangeLow + lowerInset;
    const high = rangeHigh - upperInset;
    overrides[role] = rangeStart <= rangeEnd ? [low, high] : [high, low];
    hasOverride = true;
  }

  return hasOverride ? overrides : undefined;
};
