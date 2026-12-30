import type { ScaleDefinition } from '@retikz/data';
import { BuiltinDataScale, FieldMeasurementType, resolveScaleRegistry } from '@retikz/data';

import { PositionScaleContinuity } from '../../contract';
import type { PositionScaleDescriptor } from '../../contract';
import { RetikzPlotError } from '../../error';

/** 内置位置比例尺的几何连续性、基线与刻度描述符 */
export const BUILTIN_POSITION_SCALE_DESCRIPTORS: Readonly<Partial<Record<string, PositionScaleDescriptor>>> = {
  [BuiltinDataScale.Linear]: { continuity: PositionScaleContinuity.Continuous },
  [BuiltinDataScale.Log]: { continuity: PositionScaleContinuity.Continuous, allowsBaseline: false },
  [BuiltinDataScale.Pow]: { continuity: PositionScaleContinuity.Continuous, allowsBaseline: false },
  [BuiltinDataScale.Sqrt]: { continuity: PositionScaleContinuity.Continuous, allowsBaseline: false },
  [BuiltinDataScale.Symlog]: { continuity: PositionScaleContinuity.Continuous, allowsBaseline: false },
  [BuiltinDataScale.Radial]: { continuity: PositionScaleContinuity.Continuous },
  [BuiltinDataScale.Time]: { continuity: PositionScaleContinuity.Continuous, tickKind: FieldMeasurementType.Temporal },
  [BuiltinDataScale.Band]: { continuity: PositionScaleContinuity.Discrete },
  [BuiltinDataScale.Point]: { continuity: PositionScaleContinuity.Discrete },
};

/** Plot 消费的内置数据比例尺数学定义集合 */
export const BUILTIN_PLOT_SCALES: ReadonlyArray<ScaleDefinition> = [...resolveScaleRegistry().values()];

/**
 * 合并内置与自定义比例尺数学定义并构建按类型索引的注册表
 * @param custom 自定义比例尺定义列表，默认为空数组
 * @returns 按比例尺类型名称索引的注册表
 * @throws {RetikzPlotError} 当自定义比例尺定义存在冲突或非法配置时抛出
 */
export const resolvePlotScaleRegistry = (
  custom: ReadonlyArray<ScaleDefinition> = [],
): ReadonlyMap<string, ScaleDefinition> => {
  try {
    return new Map(resolveScaleRegistry(custom));
  } catch (cause) {
    throw new RetikzPlotError('plot: invalid scale registry', { cause });
  }
};
