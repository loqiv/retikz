import type { PositionScale, RolePositionAdjustmentDefinition } from '../../contract';
import { definePositionAdjustment } from '../../contract';
import { RetikzPlotError } from '../../error';
import { createDeterministicRandom, sampleTruncatedNormal } from '../../geometry';
import type { IRPlotJitterPositionAdjustment, IRPlotJitterSpan } from '../../schemas';
import {
  BuiltinPlotPositionAdjustment,
  JitterPositionAdjustmentSchema,
  JitterSpanKind,
  PlotRandomDistributionKind,
} from '../../schemas';
import type { DimensionRole } from '../../shared';
import { isDimensionRole } from '../../shared';

/** 按当轮 `roles` 与 `roleScales` 确定 jitter 作用 role；省略时仅允许唯一具有正 `step` 的离散 role */
const selectJitterRole = (
  explicitRole: string | undefined,
  roles: ReadonlyArray<DimensionRole>,
  roleScales: Readonly<Partial<Record<DimensionRole, PositionScale>>>,
): DimensionRole => {
  if (explicitRole !== undefined) {
    if (!isDimensionRole(explicitRole) || !roles.includes(explicitRole)) {
      throw new RetikzPlotError(`plot: jitter role "${explicitRole}" is not provided by the coordinate frame`);
    }
    if (roleScales[explicitRole] === undefined) {
      throw new RetikzPlotError(`plot: jitter role "${explicitRole}" does not expose a position scale`);
    }
    return explicitRole;
  }

  const candidates = roles.filter(role => (roleScales[role]?.step ?? 0) > 0);
  if (candidates.length !== 1) {
    throw new RetikzPlotError(
      `plot: jitter without role requires exactly one discrete coordinate role, found ${candidates.length}`,
    );
  }

  return candidates[0];
};

/** 计算当轮 jitter 总宽；`ratio` 只允许正离散 `step` */
const computeJitterSpan = (
  span: IRPlotJitterSpan,
  roleScales: Readonly<Partial<Record<DimensionRole, PositionScale>>>,
  role: DimensionRole,
): number => {
  if (typeof span === 'number') return span;

  const step = roleScales[role]?.step ?? 0;
  if (!Number.isFinite(step) || step <= 0) {
    throw new RetikzPlotError(`plot: ratio jitter on role "${role}" requires a positive discrete scale step`);
  }

  return span.value * step;
};

/** 内置 role-space jitter Definition */
const jitterDefinition = {
  kind: BuiltinPlotPositionAdjustment.Jitter,
  space: 'role',
  schema: JitterPositionAdjustmentSchema,
  measure: (operation, { roles, roleScales }) => {
    const span: IRPlotJitterSpan = operation.span ?? { kind: JitterSpanKind.Ratio, value: 0.3 };
    const role = selectJitterRole(operation.role, roles, roleScales);
    const halfSpan = computeJitterSpan(span, roleScales, role) / 2;
    return { [role]: { lower: halfSpan, upper: halfSpan } };
  },
  adjust: (operation, { roles, roleScales, targets }) => {
    const span: IRPlotJitterSpan = operation.span ?? { kind: JitterSpanKind.Ratio, value: 0.3 };
    const distribution = operation.distribution ?? { kind: PlotRandomDistributionKind.Uniform };
    const seed = operation.seed ?? 0;
    const role = selectJitterRole(operation.role, roles, roleScales);
    const roleIndex = roles.indexOf(role);
    const spanSize = computeJitterSpan(span, roleScales, role);
    const random = createDeterministicRandom(seed);

    return targets.map(target => {
      const unit = random();
      if (target.mappedValues === null || spanSize === 0) return target.mappedValues;

      const mappedValues = [...target.mappedValues];
      if (distribution.kind === PlotRandomDistributionKind.Uniform) {
        mappedValues[roleIndex] += (unit - 0.5) * spanSize;
      } else {
        mappedValues[roleIndex] += sampleTruncatedNormal(unit, distribution.sigma ?? 0.5) * (spanSize / 2);
      }

      return mappedValues;
    });
  },
} satisfies RolePositionAdjustmentDefinition<IRPlotJitterPositionAdjustment>;

/** 在角色空间生成确定性随机位移的 jitter 定义，保留具体操作参数类型 */
export const jitterPositionAdjustmentDefinition = Object.freeze(definePositionAdjustment(jitterDefinition));
