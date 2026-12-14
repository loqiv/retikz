import type { AnyCellVisualScaleDefinition } from '../../contract';
import { requireCellDefinition, resolveCellDefinitionRegistry } from '../registry';
import { ORDINAL_COLOR_CELL_VISUAL_SCALE } from './ordinal';
import { SEQUENTIAL_COLOR_CELL_VISUAL_SCALE } from './sequential';
import { THRESHOLD_COLOR_CELL_VISUAL_SCALE } from './threshold';

/** 内置单元格视觉比例尺定义列表 */
export const BUILTIN_CELL_VISUAL_SCALES: ReadonlyArray<AnyCellVisualScaleDefinition> = [
  ORDINAL_COLOR_CELL_VISUAL_SCALE,
  SEQUENTIAL_COLOR_CELL_VISUAL_SCALE,
  THRESHOLD_COLOR_CELL_VISUAL_SCALE,
];

/**
 * 合并内置与自定义单元格视觉比例尺定义并构建只读注册表
 * @param custom 可选的自定义单元格视觉比例尺定义列表
 * @returns 按名称索引的视觉比例尺只读注册表
 * @throws {RetikzTableError} 当存在同名视觉比例尺定义时抛出
 */
export const resolveCellVisualScaleRegistry = (
  custom?: ReadonlyArray<AnyCellVisualScaleDefinition>,
): ReadonlyMap<string, AnyCellVisualScaleDefinition> =>
  resolveCellDefinitionRegistry(BUILTIN_CELL_VISUAL_SCALES, custom, 'visual scale');

/**
 * 从注册表中查找指定名称的单元格视觉比例尺定义
 * @param name 视觉比例尺注册名
 * @param registry 已解析的视觉比例尺注册表
 * @returns 匹配的视觉比例尺定义
 * @throws {RetikzTableError} 当指定名称未在注册表中注册时抛出
 */
export const requireCellVisualScaleDefinition = (
  name: string,
  registry: ReadonlyMap<string, AnyCellVisualScaleDefinition>,
): AnyCellVisualScaleDefinition =>
  requireCellDefinition(name, registry, { label: 'visual scale', option: 'visualScaleDefinitions' });
