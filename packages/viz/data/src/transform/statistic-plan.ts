import type { IRDataReducerOperation } from '../operators/reducer';
import { resolveReducerOperator } from '../operators/reducer';
import type { IRDataSelectorOperation } from '../operators/selector';
import { resolveSelectorOperator } from '../operators/selector';
import type { DataTransformSemanticContext } from './contract';

/** 挂载在单阶段语义上下文上的内部解析缓存键 */
const planKey = Symbol('statistics plan');

/** 语义规划阶段所需的归约与行选择器注册表子集 */
type PlanRegistries = Pick<DataTransformSemanticContext, 'dataReducerRegistry' | 'dataSelectorRegistry'>;

/** 附带单阶段解析缓存的注册表上下文，避免同一阶段内重复校验同一算子对象 */
type ScopedRegistries = PlanRegistries & {
  [planKey]?: {
    reducers?: Map<IRDataReducerOperation, ReturnType<typeof resolveReducerOperator>>;
    selectors?: Map<IRDataSelectorOperation, ReturnType<typeof resolveSelectorOperator>>;
  };
};

/** 为单个变换阶段创建带缓存的语义上下文，避免同阶段的字段分析与算子解析重复校验同一算子 */
export const createStatisticPlanContext = (
  context: DataTransformSemanticContext,
): DataTransformSemanticContext & ScopedRegistries => ({
  ...context,
  [planKey]: {},
});

/** 解析并缓存当前阶段的统计归约算子，优先复用同阶段已解析结果 */
export const resolvePlannedReducer = (operation: IRDataReducerOperation, context: ScopedRegistries) => {
  const scope = context[planKey];
  const cache = scope && (scope.reducers ??= new Map());
  const prior = cache?.get(operation);
  if (prior !== undefined) return prior;
  const resolved = resolveReducerOperator(operation, context.dataReducerRegistry);
  cache?.set(operation, resolved);
  return resolved;
};

/** 解析并缓存当前阶段的行选择器算子，优先复用同阶段已解析结果 */
export const resolvePlannedSelector = (operation: IRDataSelectorOperation, context: ScopedRegistries) => {
  const scope = context[planKey];
  const cache = scope && (scope.selectors ??= new Map());
  const prior = cache?.get(operation);
  if (prior !== undefined) return prior;
  const resolved = resolveSelectorOperator(operation, context.dataSelectorRegistry);
  cache?.set(operation, resolved);
  return resolved;
};

/** 从当前阶段已解析的统计归约算子中提取输入字段列表 */
export const plannedReducerFields = (operation: IRDataReducerOperation, context: ScopedRegistries) => {
  const operator = resolvePlannedReducer(operation, context);
  return operator.definition.inputFields?.(operator.operation as never) ?? [];
};

/** 从当前阶段已解析的统计归约算子中提取输出字段及其类型描述 */
export const plannedReducerOutputs = (operation: IRDataReducerOperation, context: ScopedRegistries) => {
  const operator = resolvePlannedReducer(operation, context);
  return operator.definition.outputs(operator.operation as never);
};

/** 从当前阶段已解析的行选择器算子中提取输入字段列表 */
export const plannedSelectorFields = (operation: IRDataSelectorOperation, context: ScopedRegistries) => {
  const operator = resolvePlannedSelector(operation, context);
  return operator.definition.inputFields?.(operator.operation as never) ?? [];
};
