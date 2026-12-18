import type { CoreProviderContribution } from '@retikz/core';

import type { TablesLoweringOptions } from '../types';
import { createTableNestedDefinitionProvider, createTableProvider } from './composite';
import { TABLE_DEFINITION_KEYS } from './option-keys';
import type { InputTableProviderContribution } from './types';

/** 运行时贡献拥有冻结的选项容器与定义列表，列表内的定义仍按原始身份注册 */
const snapshotLowerOptions = (input: TablesLoweringOptions): TablesLoweringOptions => {
  const snapshot = { ...input };
  for (const key of TABLE_DEFINITION_KEYS) {
    const entries = input[key];
    if (entries !== undefined) Object.assign(snapshot, { [key]: Object.freeze([...entries]) });
  }
  return Object.freeze(snapshot);
};

/**
 * 创建可供 React 与 Vanilla 宿主统一聚合的表格运行时提供者贡献
 * @param input 表格数据集、编译扩展选项以及单元格内嵌组合定义
 * @returns 包含根键与提供者列表的运行时贡献对象
 */
export const createTableProviderContribution = (input: InputTableProviderContribution): CoreProviderContribution => {
  const tableProvider = createTableProvider(input.data ?? {}, snapshotLowerOptions(input.lowerOptions ?? {}));
  const nestedProviders = (input.composites ?? []).map(createTableNestedDefinitionProvider);

  return {
    roots: Object.freeze([tableProvider.key, ...nestedProviders.map(provider => provider.key)]),
    providers: Object.freeze([tableProvider, ...nestedProviders]),
  };
};
