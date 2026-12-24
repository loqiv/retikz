import type { ValueOf } from '@retikz/foundation';

/** Plot React 组件及子声明标记的 `displayName` 常量表 */
export const PlotDisplayName = {
  Plot: 'RetikzPlot',
  PlotFacet: 'RetikzPlotFacet',
  PlotScaffold: 'RetikzPlotScaffold',
  PlotTrack: 'RetikzPlotTrack',
  PlotAxis: 'RetikzPlotAxis',
  PlotLegend: 'RetikzPlotLegend',
  PlotLinkStep: 'RetikzPlotLinkStep',
  LinkMark: 'RetikzPlotLinkMark',
  PathMark: 'RetikzPlotPathMark',
  PointMark: 'RetikzPlotPointMark',
  IntervalMark: 'RetikzPlotIntervalMark',
  PlotScale: 'RetikzPlotScale',
  PlotTransform: 'RetikzPlotTransform',
} as const;

/** Plot React 组件显示名称取值 */
export type PlotDisplayName = ValueOf<typeof PlotDisplayName>;
