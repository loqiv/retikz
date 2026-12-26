import type {
  AnyPositionAdjustmentDefinition,
  BoundRolePositionAdjustment,
  BoundScreenPositionAdjustment,
} from '../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../error';
import type { IRPlotJitterPositionAdjustment, IRPlotPositionAdjustmentOperation } from '../schemas';
import { BuiltinPlotPositionAdjustment, JitterSpanKind, PlotRandomDistributionKind } from '../schemas';
import type { DimensionRole } from '../shared';

/** 已解析并完成 Definition schema 校验的 Position Adjustment */
export type PositionAdjustmentOperationResolution = {
  /** 与操作种类匹配的运行时调整定义 */
  definition: AnyPositionAdjustmentDefinition;
  /** 已经通过该定义 schema 解析并确定默认值的操作 */
  operation: IRPlotPositionAdjustmentOperation;
};

/** 已完成绑定的位置调整句柄条目 */
export type BoundPositionAdjustmentEntry =
  | Readonly<{
      kind: string;
      space: 'role';
      bound: BoundRolePositionAdjustment;
    }>
  | Readonly<{
      kind: string;
      space: 'screen';
      bound: BoundScreenPositionAdjustment;
    }>;

/** 确定化内置 jitter 缺省参数，保持 Schema 外部字段可选 */
const normalizeJitterDefaults = (operation: IRPlotJitterPositionAdjustment): IRPlotJitterPositionAdjustment => {
  const distribution = operation.distribution ?? { kind: PlotRandomDistributionKind.Uniform };
  return {
    ...operation,
    span: operation.span ?? { kind: JitterSpanKind.Ratio, value: 0.3 },
    distribution:
      distribution.kind === PlotRandomDistributionKind.Normal
        ? { kind: PlotRandomDistributionKind.Normal, sigma: distribution.sigma ?? 0.5 }
        : distribution,
    seed: operation.seed ?? 0,
  };
};

/** 查找并校验 Position Adjustment operation */
export const resolvePositionAdjustmentOperation = (
  operation: IRPlotPositionAdjustmentOperation,
  registry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>,
): PositionAdjustmentOperationResolution => {
  const definition = registry.get(operation.kind);
  if (definition === undefined) {
    const available = [...registry.keys()].sort();
    throw new RetikzPlotError(
      `plot: position adjustment kind "${operation.kind}" is not registered; pass a PositionAdjustmentDefinition via options.definitions.positionAdjustments (available: ${available.join(', ')})`,
      {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: { providerKey: operation.kind, available },
      },
    );
  }

  const parsed = definition.schema.parse(operation) as IRPlotPositionAdjustmentOperation;
  const normalized =
    parsed.kind === BuiltinPlotPositionAdjustment.Jitter
      ? normalizeJitterDefaults(parsed as IRPlotJitterPositionAdjustment)
      : parsed;

  return { definition, operation: normalized };
};

/** 按坐标角色拓扑批量解析并绑定位置调整操作列表 */
export const bindPositionAdjustments = (
  adjustments: ReadonlyArray<IRPlotPositionAdjustmentOperation>,
  roles: ReadonlyArray<DimensionRole>,
  registry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>,
): ReadonlyArray<BoundPositionAdjustmentEntry> =>
  adjustments.map(raw => {
    const { definition, operation } = resolvePositionAdjustmentOperation(raw, registry);
    try {
      if (definition.space === 'role') {
        return {
          kind: operation.kind,
          space: 'role',
          bound: definition.bind(operation as never, { roles }),
        };
      }
      return {
        kind: operation.kind,
        space: 'screen',
        bound: definition.bind(operation as never, { roles }),
      };
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: position adjustment "${operation.kind}" binding failed`, { cause });
    }
  });
