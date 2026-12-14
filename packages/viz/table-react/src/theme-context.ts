import type { TableThemeDefinition } from '@retikz/table';
import { createContext, useContext } from 'react';

/** 向后代独立表格组件传递表格主题定义的 React 上下文 */
export const TableThemeDefinitionsContext = createContext<ReadonlyArray<TableThemeDefinition> | undefined>(undefined);

/**
 * 读取当前上下文中注入的表格主题定义列表
 * @returns 由外层 `<TableThemeProvider>` 合并传递的主题定义数组；未包裹提供者时返回 `undefined`
 */
export const useTableThemeDefinitions = (): ReadonlyArray<TableThemeDefinition> | undefined =>
  useContext(TableThemeDefinitionsContext);

/** 外层定义先于局部定义；未提供一侧时保留另一侧的引用 */
export const mergeTableThemeDefinitions = (
  ambient: ReadonlyArray<TableThemeDefinition> | undefined,
  local: ReadonlyArray<TableThemeDefinition> | undefined,
): ReadonlyArray<TableThemeDefinition> | undefined => {
  if (ambient === undefined) return local;
  return local === undefined ? ambient : [...ambient, ...local];
};
