import type { RolePositionAdjustmentContext, RolePositionAdjustmentDefinition } from '../../contract';
import { definePositionAdjustment } from '../../contract';
import { RetikzPlotError } from '../../error';
import { createDeterministicRandom, sampleTruncatedNormal } from '../../geometry';
import type { IRPlotJitterPositionAdjustment } from '../../schemas';
import {
  BuiltinPlotPositionAdjustment,
  JitterPositionAdjustmentSchema,
  JitterSpanKind,
  PlotRandomDistributionKind,
} from '../../schemas';
import type { DimensionRole } from '../../shared';
import { isDimensionRole } from '../../shared';

/** 解析 jitter 作用 role；省略时只允许唯一具有正 step 的离散 role */
const resolveJitterRole = (
  operation: IRPlotJitterPositionAdjustment,
  context: RolePositionAdjustmentContext,
): DimensionRole => {
  if (operation.role !== undefined) {
    if (!isDimensionRole(operation.role) || !context.roles.includes(operation.role)) {
      throw new RetikzPlotError(`plot: jitter role "${operation.role}" is not provided by the coordinate frame`);
    }

    if (context.roleScales[operation.role] === undefined) {
      throw new RetikzPlotError(`plot: jitter role "${operation.role}" does not expose a position scale`);
    }

    return operation.role;
  }

  const candidates = context.roles.filter(role => (context.roleScales[role]?.step ?? 0) > 0);
  if (candidates.length !== 1) {
    throw new RetikzPlotError(
      `plot: jitter without role requires exactly one discrete coordinate role, found ${candidates.length}`,
    );
  }

  return candidates[0];
};

/** 解析 jitter 总宽；ratio 只允许正离散 step */
const resolveJitterSpan = (
  operation: IRPlotJitterPositionAdjustment,
  context: RolePositionAdjustmentContext,
  role: DimensionRole,
): number => {
  const span = operation.span ?? { kind: JitterSpanKind.Ratio, value: 0.3 };
  if (typeof span === 'number') return span;

  const step = context.roleScales[role]?.step ?? 0;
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
  containment: Object.freeze({
    policy: 'contain',
    measure: (operation, context) => {
      const role = resolveJitterRole(operation, context);
      const halfSpan = resolveJitterSpan(operation, context, role) / 2;
      return { space: 'role', byRole: { [role]: { lower: halfSpan, upper: halfSpan } } };
    },
  }),
  initialize: (operation, context) => {
    const role = resolveJitterRole(operation, context);
    const roleIndex = context.roles.indexOf(role);
    const span = resolveJitterSpan(operation, context, role);
    const random = createDeterministicRandom(operation.seed ?? 0);

    return context.targets.map(target => {
      const unit = random();
      if (target.mappedRoles === null || span === 0) {
        return { key: target.key, mappedRoles: target.mappedRoles };
      }

      const mappedRoles = [...target.mappedRoles];
      const distribution = operation.distribution ?? { kind: PlotRandomDistributionKind.Uniform };
      if (distribution.kind === PlotRandomDistributionKind.Uniform) {
        mappedRoles[roleIndex] += (unit - 0.5) * span;
      } else {
        mappedRoles[roleIndex] += sampleTruncatedNormal(unit, distribution.sigma ?? 0.5) * (span / 2);
      }

      return { key: target.key, mappedRoles };
    });
  },
} satisfies RolePositionAdjustmentDefinition<IRPlotJitterPositionAdjustment>;

/** 在角色空间生成确定性随机位移的 jitter 定义，保留具体操作参数类型 */
export const jitterPositionAdjustmentDefinition = Object.freeze(definePositionAdjustment(jitterDefinition));
