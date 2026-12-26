import type { CanonicalTheme } from '@retikz/core';
import type { IRPlotDefaults } from '@retikz/plot';

import type { IRChartDefaults } from '../schemas';

/** Chart 主题解析器针对当前 Core Theme 返回的稀疏默认配置片段 */
export type ChartThemeSource = Readonly<{
  /** Chart 外壳的稀疏默认配置 */
  defaults?: IRChartDefaults;
  /** 透传给 Plot 的稀疏默认配置 */
  defaultPlot?: IRPlotDefaults;
}>;

/** 按 Core 主题解析 Chart 外壳与 Plot 稀疏默认配置的运行时定义 */
export type ChartThemeDefinition = Readonly<{
  /** 注册主题的唯一名称 */
  name: string;
  /** 可选的已注册父主题名称 */
  base?: string;
  /**
   * 根据当前生效的完整 Core 主题解析 Chart 外壳与 Plot 稀疏默认配置
   * @param theme 当前生效的规范化 Core 主题
   * @returns Chart 与 Plot 的稀疏默认覆盖片段
   */
  resolve: (theme: CanonicalTheme) => ChartThemeSource;
}>;

/**
 * 定义命名 Chart 主题解析器
 * @param definition 关联 Core 主题名称与 Chart/Plot 默认配置解析回调的定义对象
 * @returns 原样返回传入的主题定义
 */
export const defineChartTheme = (definition: ChartThemeDefinition): ChartThemeDefinition => definition;

/** Chart 主题解析结果，包含合成后的外壳默认值、Plot 默认片段与显示模式 */
export type ChartThemeResolution = Readonly<{
  /** 合并基础中性样式、主题继承链与源内覆盖后的 Chart 外壳默认配置 */
  defaults: IRChartDefaults;
  /** 透传给 Plot 的稀疏默认配置 */
  defaultPlot?: IRPlotDefaults;
  /** Core 主题解析得到的明暗显示模式 */
  mode: CanonicalTheme['mode'];
}>;
