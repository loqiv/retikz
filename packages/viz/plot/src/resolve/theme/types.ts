import type {
  IRPlotAreaDefaults,
  IRPlotAxisDefaults,
  IRPlotGuideTextStyle,
  IRPlotLegendGuide,
  IRPlotPaletteResolution,
  IRPlotTypographyDefaults,
} from '../../schemas';

/** 图例样式的非空配置，供主题合并和布局共用 */
export type LegendStyle = NonNullable<IRPlotLegendGuide['style']>;

/** Plot legend 解析后的视觉 defaults */
export type CanonicalLegendGuideTokens = Required<
  Pick<
    LegendStyle,
    | 'swatchSize'
    | 'sampleGap'
    | 'gap'
    | 'titleGap'
    | 'rampLength'
    | 'rampThickness'
    | 'symbolSize'
    | 'symbolScale'
    | 'symbolFit'
  >
> & {
  /** Legend title 文本样式 */
  title: IRPlotGuideTextStyle;
  /** Legend label 文本样式 */
  label: IRPlotGuideTextStyle;
};

/** Plot defaults 解析结果：lowering 只消费确定的视觉默认值 */
export type CanonicalPlotGuideTheme = {
  /** 绘图区视觉样式 */
  plotArea?: IRPlotAreaDefaults;
  /** 全局 guide 文本默认样式 */
  typography: IRPlotTypographyDefaults;
  /** 当前主题解析后的完整调色板 */
  palette: IRPlotPaletteResolution;
  /** Axis 视觉默认值 */
  axis: IRPlotAxisDefaults;
  /** Legend 视觉默认值 */
  legend: CanonicalLegendGuideTokens;
};
