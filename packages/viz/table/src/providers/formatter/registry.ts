import type { AnyCellFormatterDefinition } from '../../contract';
import { requireCellDefinition, resolveCellDefinitionRegistry } from '../registry';
import { BOOLEAN_CELL_FORMATTER } from './boolean';
import { IDENTITY_CELL_FORMATTER } from './identity';
import { NUMBER_CELL_FORMATTER } from './number';

/** 内置单元格格式化器定义列表 */
export const BUILTIN_CELL_FORMATTERS: ReadonlyArray<AnyCellFormatterDefinition> = [
  IDENTITY_CELL_FORMATTER,
  NUMBER_CELL_FORMATTER,
  BOOLEAN_CELL_FORMATTER,
];

/**
 * 合并内置与自定义单元格格式化器定义并构建只读注册表
 * @param custom 可选的自定义单元格格式化器定义列表
 * @returns 按名称索引的格式化器只读注册表
 * @throws {RetikzTableError} 当存在同名格式化器定义时抛出
 */
export const resolveCellFormatterRegistry = (
  custom?: ReadonlyArray<AnyCellFormatterDefinition>,
): ReadonlyMap<string, AnyCellFormatterDefinition> =>
  resolveCellDefinitionRegistry(BUILTIN_CELL_FORMATTERS, custom, 'formatter');

/**
 * 从注册表中查找指定名称的单元格格式化器定义
 * @param name 格式化器注册名
 * @param registry 已解析的格式化器注册表
 * @returns 匹配的格式化器定义
 * @throws {RetikzTableError} 当指定名称未在注册表中注册时抛出
 */
export const requireCellFormatterDefinition = (
  name: string,
  registry: ReadonlyMap<string, AnyCellFormatterDefinition>,
): AnyCellFormatterDefinition =>
  requireCellDefinition(name, registry, { label: 'formatter', option: 'formatterDefinitions' });
