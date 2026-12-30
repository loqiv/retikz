import type { PathDefinitionConfig, IRPosition, PathDefinitionLayoutContext } from '@retikz/core';
import type { CurveSegmentSample, Vector2 } from '@retikz/math';

import type { IRRibbonPath } from '../path-schema';
import type { CanonicalRibbonOptions } from '../resolve';

/** 合并路径基础配置与已补全默认值的带状路径选项后的编译输入 */
export type CanonicalRibbonSource = Omit<PathDefinitionConfig<IRRibbonPath>, 'kindOptions' | 'label'> &
  CanonicalRibbonOptions;

/** 支持按参数或弧长采样的单段中心线几何模型 */
export type RibbonSegment = {
  /** 按 0 到 1 之间的局部曲线参数采样位置与单位切向量 */
  sampleAt: (t: number) => CurveSegmentSample;
  /** 按距当前线段起点的弧长采样位置与单位切向量 */
  sampleAtDistance: (distance: number) => CurveSegmentSample;
  /** 当前中心线段的近似弧长 */
  length: number;
};

/** 带状路径在中心线某一采样点处的横截面几何信息 */
export type RibbonCrossSection = {
  /** 经坐标取整后的中心线采样点 */
  center: IRPosition;
  /** 当前对齐方式下横截面左侧的边界点 */
  left: IRPosition;
  /** 当前对齐方式下横截面右侧的边界点 */
  right: IRPosition;
  /** 中心线在采样点处的单位切向量 */
  tangent: Vector2;
  /** 沿横截面由右侧指向左侧的单位轴向量 */
  axis: Vector2;
  /** 当前横截面的完整带宽 */
  width: number;
};

/** 带状几何只消费宿主的路径与标签布局能力 */
export type RibbonLayoutContext = Pick<
  PathDefinitionLayoutContext,
  'round' | 'materializePath' | 'resolveHostLabel' | 'layoutHostLabels' | 'layoutBoundaryLabels'
>;
