import type { ChartThemeDefinition } from '@retikz/chart';
import { createContext, useContext } from 'react';

/** 向图表子树传递命名 Chart 主题定义的 React 上下文 */
export const ChartThemeDefinitionsContext = createContext<ReadonlyArray<ChartThemeDefinition> | undefined>(undefined);

/**
 * 读取当前上下文中注入的命名 Chart 主题定义列表
 * @returns 来自最近外层 `ChartThemeProvider` 的主题定义数组，未包裹时返回 `undefined`
 */
export const useChartThemeDefinitions = (): ReadonlyArray<ChartThemeDefinition> | undefined =>
  useContext(ChartThemeDefinitionsContext);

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
