import type { CanonicalTheme } from '@retikz/core';

import type { IRPlotAxisRule, IRPlotDefaults } from '../schemas';

/** Plot 主题定义相对中性默认基线返回的稀疏覆盖片段 */
export type PlotThemeSource = Readonly<{
  /** 可选稀疏 Plot 视觉默认配置 */
  defaults?: IRPlotDefaults;
  /** 可选有序坐标轴视觉规则列表 */
  rules?: ReadonlyArray<IRPlotAxisRule>;
}>;

/** 按 Core 主题解析 Plot 视觉默认值与坐标轴规则的运行时定义 */
export type PlotThemeDefinition = Readonly<{
  /** 与 Core 主题名称对应的开放标识 */
  name: string;
  /** 根据当前生效的完整 Core 主题解析 Plot 稀疏覆盖片段 */
  resolve: (theme: CanonicalTheme) => PlotThemeSource;
}>;

/**
 * 定义命名 Plot 主题解析器
 * @param definition 关联 Core 主题名称与 Plot 视觉默认值解析回调的定义对象
 * @returns 原样返回传入的 Plot 主题定义
 */
export const definePlotTheme = (definition: PlotThemeDefinition): PlotThemeDefinition => definition;
