import type { AnyCompositeDefinition, CompositeCoreProviderKey, CoreDependencyProvider } from '@retikz/core';
import type { ExternalDatasets } from '@retikz/data';
import {
  extractRegressionKind,
  extractStatisticOperation,
  extractTransformKind,
  mergeExternalDatasets,
} from '@retikz/data';

import type {
  AnyCellFormatterDefinition,
  AnyCellPresentationDefinition,
  AnyCellVisualScaleDefinition,
  AnyTableStructureDefinition,
  TableThemeDefinition,
} from '../../contract';
import { RetikzTableError } from '../../error';
import { extractTableStructureKind } from '../../providers';
import { TABLE_NAMESPACE, TableComposite } from '../../schemas';
import { createTableCompositeDefinitions } from '../resolve';
import type { TablesLoweringOptions } from '../types';
import { TABLE_DEFINITION_KEYS } from './option-keys';

const definitionKeys = new Set<string>(TABLE_DEFINITION_KEYS);

/** 表格组合提供者的运行时参数 */
export type TableProviderParams = Readonly<{
  /** 按引用名索引的外部行数据集 */
  datasets: ExternalDatasets;
  /** 表格编译与扩展选项 */
  lowerOptions: TablesLoweringOptions;
}>;

/** 表格组合提供者在宿主依赖注册中的公开键 */
export const tableProviderKey: CompositeCoreProviderKey = Object.freeze({
  capability: 'composite',
  namespace: TABLE_NAMESPACE,
  type: TableComposite.Table,
});

/** 按稳定键合并多个定义列表，同键条目必须指向同一对象引用 */
const mergeByIdentity = <T>(
  optionSets: ReadonlyArray<TablesLoweringOptions>,
  entriesOf: (options: TablesLoweringOptions) => ReadonlyArray<T> | undefined,
  keyOf: (value: T) => string,
  label: string,
): Array<T> => {
  const merged = new Map<string, T>();

  for (const options of optionSets) {
    const entries = entriesOf(options);
    if (entries === undefined) continue;
    for (const value of entries) {
      const key = keyOf(value);
      const current = merged.get(key);
      if (current !== undefined && !Object.is(current, value)) {
        throw new RetikzTableError(`table: runtime contribution ${label} conflict for "${key}"`);
      }

      if (current === undefined) merged.set(key, value);
    }
  }

  return [...merged.values()];
};

/** 合并除注册定义外的其余表格编译选项并在值冲突时抛出错误 */
const mergeSharedLowerOptions = (optionSets: ReadonlyArray<TablesLoweringOptions>): Record<string, unknown> => {
  const merged: Record<string, unknown> = {};

  for (const options of optionSets) {
    for (const [key, value] of Object.entries(options as Record<string, unknown>)) {
      if (value === undefined || definitionKeys.has(key)) continue;

      if (Object.hasOwn(merged, key) && !Object.is(merged[key], value)) {
        throw new RetikzTableError(`table: runtime contribution lower option "${key}" conflict`);
      }

      merged[key] = value;
    }
  }

  return merged;
};

/** 合并多份表格贡献中的编译选项 */
const mergeLowerOptions = (optionSets: ReadonlyArray<TablesLoweringOptions>): TablesLoweringOptions => {
  const structureDefinitions = mergeByIdentity<AnyTableStructureDefinition>(
    optionSets,
    options => options.structureDefinitions,
    extractTableStructureKind,
    'structure definition',
  );
  const presentationDefinitions = mergeByIdentity<AnyCellPresentationDefinition>(
    optionSets,
    options => options.presentationDefinitions,
    definition => definition.name,
    'presentation definition',
  );
  const formatterDefinitions = mergeByIdentity<AnyCellFormatterDefinition>(
    optionSets,
    options => options.formatterDefinitions,
    definition => definition.name,
    'formatter definition',
  );
  const visualScaleDefinitions = mergeByIdentity<AnyCellVisualScaleDefinition>(
    optionSets,
    options => options.visualScaleDefinitions,
    definition => definition.name,
    'visual scale definition',
  );
  const tableThemeDefinitions = mergeByIdentity<TableThemeDefinition>(
    optionSets,
    options => options.tableThemeDefinitions,
    definition => definition.name,
    'theme definition',
  );

  return {
    ...mergeSharedLowerOptions(optionSets),
    fieldOrderDefinitions: mergeByIdentity(
      optionSets,
      options => options.fieldOrderDefinitions,
      definition => definition.name,
      'field order',
    ),
    formatDefinitions: mergeByIdentity(
      optionSets,
      options => options.formatDefinitions,
      definition => definition.name,
      'field format',
    ),
    transformDefinitions: mergeByIdentity(
      optionSets,
      options => options.transformDefinitions,
      definition => extractTransformKind(definition.schema),
      'transform definition',
    ),
    statisticsReducerDefinitions: mergeByIdentity(
      optionSets,
      options => options.statisticsReducerDefinitions,
      definition => extractStatisticOperation(definition.schema),
      'reducer definition',
    ),
    rowSelectorDefinitions: mergeByIdentity(
      optionSets,
      options => options.rowSelectorDefinitions,
      definition => extractStatisticOperation(definition.schema),
      'selector definition',
    ),
    regressionDefinitions: mergeByIdentity(
      optionSets,
      options => options.regressionDefinitions,
      definition => extractRegressionKind(definition.schema),
      'regression definition',
    ),
    transformImplementations: mergeByIdentity(
      optionSets,
      options => options.transformImplementations,
      implementation => extractTransformKind(implementation.definition.schema),
      'transform implementation',
    ),
    statisticsReducerImplementations: mergeByIdentity(
      optionSets,
      options => options.statisticsReducerImplementations,
      implementation => extractStatisticOperation(implementation.definition.schema),
      'reducer implementation',
    ),
    rowSelectorImplementations: mergeByIdentity(
      optionSets,
      options => options.rowSelectorImplementations,
      implementation => extractStatisticOperation(implementation.definition.schema),
      'selector implementation',
    ),
    regressionImplementations: mergeByIdentity(
      optionSets,
      options => options.regressionImplementations,
      implementation => extractRegressionKind(implementation.definition.schema),
      'regression implementation',
    ),
    ...(structureDefinitions.length === 0 ? {} : { structureDefinitions }),
    ...(formatterDefinitions.length === 0 ? {} : { formatterDefinitions }),
    ...(presentationDefinitions.length === 0 ? {} : { presentationDefinitions }),
    ...(visualScaleDefinitions.length === 0 ? {} : { visualScaleDefinitions }),
    ...(tableThemeDefinitions.length === 0 ? {} : { tableThemeDefinitions }),
  };
};

/** 合并表格贡献的数据集与编译选项并生成唯一的表格组合定义 */
const makeTableDefinition: CoreDependencyProvider<TableProviderParams>['makeDefinition'] = contributions =>
  createTableCompositeDefinitions(
    mergeExternalDatasets(contributions.map(params => params.datasets)),
    mergeLowerOptions(contributions.map(params => params.lowerOptions)),
  )[0];

/** 校验同键嵌套组合定义指向同一对象引用后返回该定义 */
const makeNestedDefinition: CoreDependencyProvider<AnyCompositeDefinition>['makeDefinition'] = definitions => {
  const definition = definitions[0];
  if (definitions.some(candidate => candidate !== definition)) {
    throw new RetikzTableError(`table: nested definition conflict for "${definition.namespace}.${definition.type}"`);
  }
  return definition;
};

/**
 * 创建携带数据集与编译选项的表格组合依赖提供者
 * @param data 按数据集引用名索引的外部行数据集
 * @param lowerOptions 表格结构、格式化、呈现、视觉编码、主题与数据扩展选项
 * @returns 已冻结的 Core 依赖提供者，供宿主聚合生成唯一表格组合定义
 */
export const createTableProvider = (
  data: ExternalDatasets,
  lowerOptions: TablesLoweringOptions,
): CoreDependencyProvider<TableProviderParams> =>
  Object.freeze({
    key: tableProviderKey,
    params: Object.freeze({ datasets: Object.freeze({ ...data }), lowerOptions }),
    makeDefinition: makeTableDefinition,
  });

/**
 * 创建用于透传单元格内嵌组合定义的依赖提供者
 * @param definition 单元格内容所需的外部 Tier 2 组合定义
 * @returns 已冻结的 Core 依赖提供者
 */
export const createTableNestedDefinitionProvider = (
  definition: AnyCompositeDefinition,
): CoreDependencyProvider<AnyCompositeDefinition> =>
  Object.freeze({
    key: Object.freeze({ capability: 'composite', namespace: definition.namespace, type: definition.type }),
    params: definition,
    makeDefinition: makeNestedDefinition,
  });
