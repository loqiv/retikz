import type { Vector2 } from '@retikz/math';

import type { CoordinateFrame, DimensionRole } from '../coordinate';
import type { InputMarkInstance, MarkChannels } from '../mark';
import type { PositionScale } from './scale';

/** 逐点域留白的独立观测目标 */
export type DomainPaddingTarget = {
  /** 与 placement target 一致的稳定身份；启用位置调整时必填 */
  key?: string;
  /** 按 coordinate roles 排列的位置值 */
  values: ReadonlyArray<unknown>;
  /** 各角色方向上的尺寸半径，单位为屏幕输出单位 */
  extent: ReadonlyArray<number>;
  /** 屏幕空间固定偏移 `[dx, dy]`；提供时按各角色边界法向分别折算两端外延 */
  screenOffset?: Readonly<Vector2>;
};

/** 图元提供已完成尺寸映射、尚未执行位置映射的观测目标，供位置定义域留白测量消费 */
export type MarkDomainPaddingCapability<T> = (
  mark: T,
  instances: InputMarkInstance,
  roles: ReadonlyArray<DimensionRole>,
  channels: MarkChannels,
) => Array<DomainPaddingTarget>;

/** 在参数空间中可由两端留白重建的位置映射 */
export type DomainPaddingScale = {
  /** 不钳位的基准域归一化映射，非法值返回 NaN */
  normalize: (value: unknown) => number;
  /** 输出位置到归一化参数；省略表示对 range 仿射，径向面积映射使用平方参数 */
  parameter?: (position: number, range: readonly [number, number]) => number;
  /** 两端留白以归一化参数空间的比例表示，创建最终位置 scale */
  createScale: (padding: { lower: number; upper: number }, range: readonly [number, number]) => PositionScale;
};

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
  mappedRoles: ReadonlyArray<number>;
  /** 当前角色上的图元外缘半径 */
  extent: number;
  /** 两端额外净空 */
  clearance: CoordinateDomainPaddingExtents;
};

/** Coordinate 提供各角色的绘图区边界度量 */
export type CoordinateDomainPaddingCapability = {
  /** 支持逐点留白的轴向角色 */
  roles: ReadonlyArray<DimensionRole>;
  /** 将屏幕外缘及净空转成两端 role range 距离；循环角色返回 null，不制造接缝 */
  measure?: (context: CoordinateDomainPaddingMeasureContext) => CoordinateDomainPaddingExtents | null;
};
