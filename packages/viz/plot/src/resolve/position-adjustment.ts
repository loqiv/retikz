import type { AnyPositionAdjustmentDefinition } from '../contract';
import { RetikzPlotError } from '../error';
import type { IRPlotPositionAdjustmentOperation } from '../schemas';

/** 已解析并完成 Definition schema 校验的 Position Adjustment */
export type PositionAdjustmentOperationResolution = {
  /** 与操作种类匹配的运行时调整定义 */
  definition: AnyPositionAdjustmentDefinition;
  /** 已经通过该定义 schema 解析的操作 */
  operation: IRPlotPositionAdjustmentOperation;
};

/** 查找并校验 Position Adjustment operation */
export const resolvePositionAdjustmentOperation = (
  operation: IRPlotPositionAdjustmentOperation,
  registry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>,
): PositionAdjustmentOperationResolution => {
  const definition = registry.get(operation.kind);
  if (definition === undefined) {
    throw new RetikzPlotError(
      `plot: position adjustment kind "${operation.kind}" is not registered; pass a PositionAdjustmentDefinition via options.definitions.positionAdjustments`,
    );
  }

  const parsed = definition.schema.parse(operation) as IRPlotPositionAdjustmentOperation;

  return { definition, operation: parsed };
};
