import { strictObject } from 'zod';

import type { AnyCellPresentationDefinition } from '../contract';
import { defineCellPresentation } from '../contract';
import { BuiltinTableCellPresentation } from '../schemas';
import { requireCellDefinition, resolveCellDefinitionRegistry } from './registry';

/** 将标量值转为 Core 文本节点的内置单元格呈现器 */
export const TEXT_CELL_PRESENTATION = defineCellPresentation({
  name: BuiltinTableCellPresentation.Text,
  optionsSchema: strictObject({}),
  present: ({ value }) => ({
    type: 'node',
    position: [0, 0],
    text: value === null ? '' : String(value),
    style: { stroke: 'none', fill: 'none' },
    layout: { padding: 0 },
  }),
});

/** 内置单元格呈现器定义列表 */
export const BUILTIN_CELL_PRESENTATIONS: ReadonlyArray<AnyCellPresentationDefinition> = [TEXT_CELL_PRESENTATION];

/**
 * 合并内置与自定义单元格呈现器定义并构建只读注册表
 * @param custom 可选的自定义单元格呈现器定义列表
 * @returns 按名称索引的呈现器只读注册表
 * @throws {RetikzTableError} 当存在同名呈现器定义时抛出
 */
export const resolveCellPresentationRegistry = (
  custom?: ReadonlyArray<AnyCellPresentationDefinition>,
): ReadonlyMap<string, AnyCellPresentationDefinition> =>
  resolveCellDefinitionRegistry(BUILTIN_CELL_PRESENTATIONS, custom, 'presentation');

/**
 * 从注册表中查找指定名称的单元格呈现器定义
 * @param name 呈现器注册名
 * @param registry 已解析的呈现器注册表
 * @returns 匹配的呈现器定义
 * @throws {RetikzTableError} 当指定名称未在注册表中注册时抛出
 */
export const requireCellPresentationDefinition = (
  name: string,
  registry: ReadonlyMap<string, AnyCellPresentationDefinition>,
): AnyCellPresentationDefinition =>
  requireCellDefinition(name, registry, { label: 'presentation', option: 'presentationDefinitions' });
