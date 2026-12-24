import type { IRScope, TextBlockMeasurer } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import type { IRPlotAxisGuide } from '../schemas';
import type { Cartesian1DCoordinateFrame, PolarCoordinateFrame } from './coordinate';
import type { ProvenanceContext } from './runtime';
import type { PositionScale, TickSet } from './scale';

/** 图例呈现形态 */
export const LegendForm = {
  /** 离散色块 */
  Swatch: 'swatch',
  /** 连续色带 */
  Ramp: 'ramp',
  /** 梯度尺寸符号 */
  Size: 'size',
  /** 离散形状符号 */
  Symbol: 'symbol',
} as const;

/** 图例呈现形态取值 */
export type LegendForm = ValueOf<typeof LegendForm>;

/**
 * 坐标轴引导组件下沉上下文
 * @description 二维笛卡尔坐标系使用 `plotArea`、`projectX`、`projectY` 与对应刻度集；一维笛卡尔与极坐标系由 `frame` 驱动直线或极坐标几何
 */
export type GuideContext = {
  /** 当前 Plot 入口作用域绑定的 Core 无槽位文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /** 缩进后的绘图区矩形，用于二维笛卡尔坐标轴线与网格框 */
  plotArea: BoundsRect;
  /** x 维位置比例尺（含 band 中心），供笛卡尔坐标轴使用 */
  projectX: PositionScale;
  /** y 维位置比例尺，供笛卡尔坐标轴使用 */
  projectY: PositionScale;
  /** x 轴刻度集，供坐标轴与同维网格复用 */
  xTicks: TickSet;
  /** y 轴刻度集，供坐标轴与同维网格复用 */
  yTicks: TickSet;
  /** 标签字号，与布局测量保持一致 */
  fontSize: number;
  /** 坐标轴标题或组合标签与坐标轴之间的固定间距；省略时使用默认间距 */
  labelGap?: number;
  /** 一维笛卡尔或极坐标帧，用于任意角直线轴与角向/径向轴几何计算 */
  frame?: PolarCoordinateFrame | Cartesian1DCoordinateFrame;
  /** 角向刻度集，供极坐标角向坐标轴与网格复用 */
  angularTicks?: TickSet;
  /** 径向刻度集，供极坐标径向坐标轴与网格复用 */
  radialTicks?: TickSet;
};

/** 坐标轴引导组件下沉结果，包含可选网格层与坐标轴层 */
export type LoweredGuide = {
  /** 网格层 Scope；启用网格且存在刻度或定义域边界时非空，否则为 `null` */
  gridLayer: IRScope | null;
  /** 坐标轴层 Scope，包含轴线、刻度线与可选标签；无可见元素时为 `null` */
  axisLayer: IRScope | null;
};

/**
 * 坐标轴引导组件下沉函数签名
 * @param guide 待下沉的坐标轴引导组件配置
 * @param ctx 坐标轴下沉上下文
 * @param provenance 可选的数据来源追踪上下文
 * @returns 下沉生成的网格层与坐标轴层 Scope
 */
export type GuideLowerer = (guide: IRPlotAxisGuide, ctx: GuideContext, provenance?: ProvenanceContext) => LoweredGuide;
