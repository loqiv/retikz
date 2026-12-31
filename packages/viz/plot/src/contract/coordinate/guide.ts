import type { PathCommand } from '@retikz/core';
import type { NumericRange } from '@retikz/math';

import type { DimensionRole } from '../../shared';
import type { AxisGeometry, CoordinateAxisProjectionContext } from '../guide';
import type { MappedRoleValue } from '../scale';

/** 单条网格线的几何投影上下文 */
export type CoordinateGridLineContext = Readonly<{
  /** 网格线对应的坐标位置角色 */
  role: DimensionRole;
  /** 网格线在该角色比例尺映射空间中的值 */
  mappedValue: MappedRoleValue;
  /**
   * 可选的角色视觉跨度范围覆盖
   * @description 显式给出的角色以该范围决定网格跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围
   */
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

/** 传给 `CoordinateGuideDefinition.projectGridLine` 的扩展网格投影上下文（附带逻辑跨度基线） */
export type CoordinateGridProjectionContext = CoordinateGridLineContext &
  Readonly<{
    /** 坐标系在应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向） */
    logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  }>;

/** 坐标系提供的空间引导几何能力（仅产出单轴几何与网格路径命令，不产出 Core 场景树 IR） */
export type CoordinateGuideCapability = Readonly<{
  /** 投影单根坐标轴，省略时使用通用曲轴投影，返回 null 跳过整根轴 */
  projectAxis?: (context: CoordinateAxisProjectionContext) => AxisGeometry | null;
  /**
   * 将单条网格线投影为 Core `PathCommand` 二维几何路径（可选）
   * @description 设为 `null` 表示该坐标系显式不绘制网格（如一维直线轴），在刻度解析前静默跳过；省略（`undefined`）时，满足 `canProjectSegment` 的二维坐标系自动启用正交参数采样拟合兜底，一维或三维及以上坐标系在作者显式启用 `guide.grid` 时 fail-loud；提供函数时返回 `null` 表示该位置无可绘网格线
   * @param context 单条网格线的角色、输出空间投影坐标与可选跨度覆盖
   * @returns 网格线二维几何路径命令；该位置无可绘网格线时返回 `null`
   */
  projectGridLine?: ((context: CoordinateGridLineContext) => ReadonlyArray<PathCommand> | null) | null;
}>;
