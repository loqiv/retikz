import type { Position } from '@retikz/math';

import type { AnyPositionAdjustmentDefinition, ProjectedMarkAdjustmentTarget } from '../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../error';
import type { IRPlotJitterPositionAdjustment, IRPlotPositionAdjustmentOperation } from '../schemas';
import { BuiltinPlotPositionAdjustment, JitterSpanKind, PlotRandomDistributionKind } from '../schemas';

/** 一次位置调整执行的最终位置结果（包内契约） */
export type MarkPositionResolution = {
  /** 包含角色值与最终屏幕位置的目标列表 */
  targets: ReadonlyArray<ProjectedMarkAdjustmentTarget>;
  /** 按稳定 target key 读取最终屏幕位置 */
  positionFor: (key: string) => Position | null;
  /** 按同一稳定 key 读取目标事实源，包含角色调整后的参数 */
  targetFor: (key: string) => ProjectedMarkAdjustmentTarget | undefined;
};

/** 已解析并完成 Definition schema 校验的 Position Adjustment */
export type PositionAdjustmentOperationResolution = {
  /** 与操作种类匹配的运行时调整定义 */
  definition: AnyPositionAdjustmentDefinition;
  /** 已经通过该定义 schema 解析并确定默认值的操作 */
  operation: IRPlotPositionAdjustmentOperation;
};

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
