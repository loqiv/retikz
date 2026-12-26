import type { ScaleDefinition } from '@retikz/data';
import { FieldMeasurementType, resolveScaleRegistry } from '@retikz/data';

import type { PositionScalePolicy } from '../../contract';
import { RetikzPlotError } from '../../error';

/** 内置位置比例尺的几何连续性、基线与刻度消费策略 */
export const POSITION_SCALE_POLICIES: Readonly<Partial<Record<string, PositionScalePolicy>>> = {
  linear: { continuity: 'continuous', allowsBaseline: true },
  log: { continuity: 'continuous', allowsBaseline: false },
  pow: { continuity: 'continuous', allowsBaseline: false },
  sqrt: { continuity: 'continuous', allowsBaseline: false },
  symlog: { continuity: 'continuous', allowsBaseline: false },
  radial: { continuity: 'continuous', allowsBaseline: true, padding: 'radial' },
  time: { continuity: 'continuous', allowsBaseline: true, tickKind: FieldMeasurementType.Temporal },
  band: { continuity: 'discrete', allowsBaseline: true },
  point: { continuity: 'discrete', allowsBaseline: true },
};

/** Plot 消费的内置数据比例尺数学定义集合 */
export const BUILTIN_PLOT_SCALES: ReadonlyArray<ScaleDefinition> = [...resolveScaleRegistry().values()];

/**
 * 合并内置与自定义比例尺数学定义并构建按类型索引的注册表
 * @param custom 自定义比例尺定义列表，默认为空数组
 * @returns 按比例尺类型名称索引的注册表
 * @throws {RetikzPlotError} 当自定义比例尺定义存在冲突或非法配置时抛出
 */
export const resolvePlotScaleRegistry = (custom: ReadonlyArray<ScaleDefinition> = []): Map<string, ScaleDefinition> => {
  try {
    return new Map(resolveScaleRegistry(custom));
  } catch (cause) {
    throw new RetikzPlotError('plot: invalid scale registry', { cause });
  }
};
