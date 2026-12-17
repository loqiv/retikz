import type { IRDataReducerOperation } from '../operators/reducer';
import { resolveReducerDependency } from '../operators/reducer';
import type { IRDataSelectorOperation } from '../operators/selector';
import { resolveSelectorDependency } from '../operators/selector';
import type { TransformSemanticContext } from './contract';

/** 挂载在单阶段语义上下文上的内部解析缓存键 */
const planKey = Symbol('statistics plan');

/** 语义规划阶段所需的归约与行选择器注册表子集 */
type PlanRegistries = Pick<TransformSemanticContext, 'statisticsReducerRegistry' | 'rowSelectorRegistry'>;

/** 附带单阶段解析缓存的注册表上下文，避免同一阶段内重复校验同一算子对象 */
type ScopedRegistries = PlanRegistries & {
  [planKey]?: {
    reducers?: Map<IRDataReducerOperation, ReturnType<typeof resolveReducerDependency>>;
    selectors?: Map<IRDataSelectorOperation, ReturnType<typeof resolveSelectorDependency>>;
  };
};

/** 为单个变换阶段创建带缓存的语义上下文，避免同阶段的字段分析与依赖解析重复校验同一算子 */
export const createStatisticPlanContext = (
  context: TransformSemanticContext,
): TransformSemanticContext & ScopedRegistries => ({
  ...context,
  [planKey]: {},
});

/** 解析并缓存当前阶段的统计归约依赖，优先复用同阶段已解析结果 */
export const resolvePlannedReducer = (operation: IRDataReducerOperation, context: ScopedRegistries) => {
  const scope = context[planKey];
  const cache = scope && (scope.reducers ??= new Map());
  const prior = cache?.get(operation);
  if (prior !== undefined) return prior;
  const resolved = resolveReducerDependency(operation, context.statisticsReducerRegistry);
  cache?.set(operation, resolved);
  return resolved;
};

/** 解析并缓存当前阶段的行选择器依赖，优先复用同阶段已解析结果 */
export const resolvePlannedSelector = (operation: IRDataSelectorOperation, context: ScopedRegistries) => {
  const scope = context[planKey];
  const cache = scope && (scope.selectors ??= new Map());
  const prior = cache?.get(operation);
  if (prior !== undefined) return prior;
  const resolved = resolveSelectorDependency(operation, context.rowSelectorRegistry);
  cache?.set(operation, resolved);
  return resolved;
};

/** 从当前阶段已解析的统计归约依赖中提取输入字段列表 */
export const plannedReducerFields = (operation: IRDataReducerOperation, context: ScopedRegistries) => {
  const dependency = resolvePlannedReducer(operation, context);
  return dependency.definition.inputFields?.(dependency.operation as never) ?? [];
};

/** 从当前阶段已解析的统计归约依赖中提取输出字段及其类型描述 */
export const plannedReducerOutputs = (operation: IRDataReducerOperation, context: ScopedRegistries) => {
  const dependency = resolvePlannedReducer(operation, context);
  return dependency.definition.outputs(dependency.operation as never);
};

/** 从当前阶段已解析的行选择器依赖中提取输入字段列表 */
export const plannedSelectorFields = (operation: IRDataSelectorOperation, context: ScopedRegistries) => {
  const dependency = resolvePlannedSelector(operation, context);
  return dependency.definition.inputFields?.(dependency.operation as never) ?? [];
};
