import type { RolePositionAdjustmentContext, RolePositionAdjustmentDefinition } from '../../contract';
import { definePositionAdjustment } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotJitterPositionAdjustment } from '../../schemas';
import {
  BuiltinPlotPositionAdjustment,
  JitterPositionAdjustmentSchema,
  JitterSpanKind,
  PlotRandomDistributionKind,
} from '../../schemas';
import type { DimensionRole } from '../../shared';
import { isDimensionRole } from '../../shared';

/** 稳定的 32 位伪随机序列；只由显式 seed 与 target 顺序决定 */
const createRandom = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    // 每次更新保持 32 位环绕，避免长序列累加越过安全整数范围
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

/** 以有限项近似标准正态分布累积分布函数，供截断正态的分位数求解使用 */
const calculateNormalCdf = (value: number, sigma: number): number => {
  const normalizedValue = value / sigma;
  const sign = normalizedValue < 0 ? -1 : 1;
  const absoluteValue = Math.abs(normalizedValue);
  const t = 1 / (1 + 0.2316419 * absoluteValue);
  const density = 0.3989422804014327 * Math.exp(-(absoluteValue * absoluteValue) / 2);
  const tail = density * ((((1.330274429 * t - 1.821255978) * t + 1.781477937) * t - 0.356563782) * t + 0.31938153) * t;
  const probability = 1 - tail;

  return sign === 1 ? probability : 1 - probability;
};

/** 用固定次数二分求解 [-1, 1] 支持域内的截断正态分位数 */
const sampleTruncatedNormal = (unit: number, sigma: number): number => {
  const lowerProbability = calculateNormalCdf(-1, sigma);
  const upperProbability = calculateNormalCdf(1, sigma);
  const probability = lowerProbability + unit * (upperProbability - lowerProbability);
  let lower = -1;
  let upper = 1;

  for (let iteration = 0; iteration < 32; iteration += 1) {
    const midpoint = (lower + upper) / 2;
    if (calculateNormalCdf(midpoint, sigma) < probability) {
      lower = midpoint;
    } else {
      upper = midpoint;
    }
  }

  return (lower + upper) / 2;
};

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
    const random = createRandom(operation.seed ?? 0);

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
