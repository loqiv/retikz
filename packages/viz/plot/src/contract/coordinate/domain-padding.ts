import type { DimensionRole } from '../../shared';
import type { CoordinateFrame } from './types';

/** 坐标角色两端的留白距离或净空度量 */
export type CoordinateDomainPaddingExtents = {
  /** 角色定义域下端的外延距离或净空 */
  lower: number;
  /** 角色定义域上端的外延距离或净空 */
  upper: number;
};

/** 坐标系逐点留白度量回调的输入上下文 */
export type CoordinateDomainPaddingMeasureContext = {
  /** 当前坐标帧 */
  frame: CoordinateFrame;
  /** 当前测量角色 */
  role: DimensionRole;
  /** 按坐标角色顺序排列的最终映射位置 */
  mappedValues: ReadonlyArray<number>;
  /** 当前角色上的图元外缘半径 */
  extent: number;
  /** 两端额外净空 */
  clearance: CoordinateDomainPaddingExtents;
};

/** Coordinate 提供各角色的绘图区边界度量 */
export type CoordinateDomainPaddingCapability = {
  /** 支持逐点留白的轴向角色 */
  roles: ReadonlyArray<DimensionRole>;
  /** 沿屏幕正交轴展开的角色到屏幕轴向（`'x'` 或 `'y'`）的映射；省略表示非笛卡尔屏幕轴，留白按各向同性半径估算 */
  screenAxes?: Partial<Record<DimensionRole, 'x' | 'y'>>;
  /** 将屏幕外缘及净空转成两端 role range 距离；循环角色返回 null，不制造接缝 */
  measure?: (context: CoordinateDomainPaddingMeasureContext) => CoordinateDomainPaddingExtents | null;
};
