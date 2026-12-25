import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import { isRecord } from '@retikz/foundation';

import type { TableThemeDefinition } from '../../contract';
import { RetikzTableError, RetikzTableErrorCode } from '../../error';
import { TableDefaultsSchema } from '../../schemas';
import type { IRTableDefaults } from '../../schemas';
import type { DeepReadonly } from '../../shared';
import { cloneTableBaselineDefaults } from './presets';
import { resolveTableThemeRegistry } from './registry';
import type { TableThemeContext, TableThemeDefaultsResolution, TableThemeDefaultsSource } from './types';

/** 清除默认样式补丁中的 `null` 清除标记及由此产生的空分组对象 */
const pruneClearedRecords = (value: unknown, preserveRoot = false): unknown => {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) return [...value];
  if (!isRecord(value)) return value;

  const result: Record<string, unknown> = {};
  Object.entries(value).forEach(([field, child]) => {
    const pruned = pruneClearedRecords(child);
    if (pruned === undefined) return;
    if (isRecord(pruned) && Object.keys(pruned).length === 0) return;

    result[field] = pruned;
  });

  return preserveRoot || Object.keys(result).length > 0 ? result : undefined;
};

const mergeRecord = (
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  atomicField: 'padding' | 'background',
): Record<string, unknown> => {
  const result: Record<string, unknown> = { ...current };
  Object.entries(patch).forEach(([field, value]) => {
    if (value === undefined) return;
    if (value === null) {
      delete result[field];
      return;
    }

    if (isRecord(value) && Object.values(value).every(child => child === undefined)) return;

    if (
      isRecord(result[field]) &&
      isRecord(value) &&
      (Object.hasOwn(result[field], 'kind') || Object.hasOwn(value, 'kind'))
    ) {
      result[field] = value;
      return;
    }

    if (isRecord(result[field]) && isRecord(value) && field !== atomicField) {
      result[field] = mergeRecord(result[field], value, atomicField);
      return;
    }

    result[field] = value;
  });

  return result;
};

/**
 * 按表格默认样式语义合并两份稀疏默认值片段
 * @param current 下层默认值片段
 * @param patch 上层覆盖补丁；字段为 `null` 时清除下层对应默认值
 * @returns 合并并清理空分组后的默认值对象
 */
export const mergeTableDefaults = (
  current: IRTableDefaults | undefined,
  patch: DeepReadonly<IRTableDefaults> | undefined,
): IRTableDefaults => {
  if (patch === undefined) return { ...(current ?? {}) };

  const result: Record<string, unknown> = { ...(current ?? {}) };
  for (const key of ['defaultCellStyle', 'layout', 'defaultCellLayout', 'defaultVisual'] as const) {
    const group = patch[key];
    if (group === null) delete result[key];
    else if (isRecord(group)) {
      const base = result[key];
      result[key] = mergeRecord(
        isRecord(base) ? base : {},
        group,
        key === 'defaultCellLayout' ? 'padding' : 'background',
      );
    }
  }

  return pruneClearedRecords(result, true) as IRTableDefaults;
};

const sourceRecordsOf = (layers: ReadonlyArray<TableThemeDefaultsSource>): ReadonlyArray<TableThemeDefaultsSource> =>
  layers.map(layer => ({
    kind: layer.kind,
    path: layer.path,
    ...(layer.defaults === undefined ? {} : { defaults: layer.defaults }),
  }));

/**
 * 根据生效 Core 主题与已注入表格主题定义解析表格默认样式
 * @param canonicalTheme 当前生效的 Core 主题上下文，默认采用浅色主题与默认调色板
 * @param tableThemeDefinitions 可选的表格主题定义列表
 * @returns 已冻结的表格默认样式解析结果与按级联顺序排列的来源层记录
 * @throws {RetikzTableError} 当指定了主题名称但未注册对应定义、存在重复注册或主题解析器抛错时抛出
 */
export const resolveTableThemeDefaults = (
  canonicalTheme: TableThemeContext = DEFAULT_CANONICAL_THEME,
  tableThemeDefinitions: ReadonlyArray<TableThemeDefinition> | undefined = undefined,
): TableThemeDefaultsResolution => {
  const { name, mode, colors } = canonicalTheme;
  const definitions = resolveTableThemeRegistry(tableThemeDefinitions);
  const definition = name === undefined ? undefined : definitions.get(name);
  if (name !== undefined && definition === undefined) {
    const available = [...definitions.keys()].sort();
    throw new RetikzTableError({
      code: RetikzTableErrorCode.ProviderUnknown,
      message: `Table theme '${name}' is not registered.`,
      details: { providerKey: name, available },
    });
  }

  const neutralDefaults = mergeTableDefaults(cloneTableBaselineDefaults(mode), {
    defaultVisual: { categorical: [...colors.categorical] },
  });
  const layers: Array<TableThemeDefaultsSource> = [
    { kind: 'neutral', path: `$default/${mode}`, defaults: neutralDefaults },
  ];
  if (definition !== undefined) {
    try {
      const source = definition.resolve(canonicalTheme);
      const parsedDefaults = source.defaults === undefined ? undefined : TableDefaultsSchema.parse(source.defaults);
      layers.push({
        kind: 'style',
        path: `$style/${name}/${mode}`,
        ...(parsedDefaults === undefined ? {} : { defaults: parsedDefaults }),
      });
    } catch (cause) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.ThemeInvalid,
        message: `Table theme '${name}' resolution failed.`,
        details: { providerKey: name },
        cause,
      });
    }
  }

  const defaults = layers.reduce<IRTableDefaults>(
    (resolvedDefaults, layer) => mergeTableDefaults(resolvedDefaults, layer.defaults),
    {},
  );

  return {
    ...(name === undefined ? {} : { name }),
    mode,
    defaults,
    layers: sourceRecordsOf(layers),
  };
};
