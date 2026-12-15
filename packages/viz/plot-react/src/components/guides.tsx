import type { InputPlotAxis, InputPlotLegend } from '@retikz/plot-vanilla';
import type { FC } from 'react';

import { PlotDisplayName } from '../display-name';

/** PlotAxis 组件的 React 作者属性 */
export type PlotAxisProps = InputPlotAxis;

/** PlotLegend 组件的 React 作者属性 */
export type PlotLegendProps = InputPlotLegend;

/** 坐标轴声明组件 */
export const PlotAxis: FC<PlotAxisProps> = () => null;
PlotAxis.displayName = PlotDisplayName.PlotAxis;

/** 图例声明组件 */
export const PlotLegend: FC<PlotLegendProps> = () => null;
PlotLegend.displayName = PlotDisplayName.PlotLegend;
