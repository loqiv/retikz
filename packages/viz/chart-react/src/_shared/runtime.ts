/**
 * 按外层在前、局部在后的顺序组合当前主题域的定义
 * @template TDefinition Chart 或 Plot 主题定义
 * @param ambient 从外层上下文继承的主题定义
 * @param local 当前组件显式传入的主题定义
 * @returns 单侧未提供时原样返回另一侧
 */
export const mergeThemeDefinitions = <TDefinition>(
  ambient: ReadonlyArray<TDefinition> | undefined,
  local: ReadonlyArray<TDefinition> | undefined,
): ReadonlyArray<TDefinition> | undefined => {
  if (ambient === undefined) return local;
  return local === undefined ? ambient : [...ambient, ...local];
};
