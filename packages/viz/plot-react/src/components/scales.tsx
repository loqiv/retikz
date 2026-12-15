import type { InputPlotScale } from '@retikz/plot-vanilla';
import type { FC } from 'react';

import { PlotDisplayName } from '../display-name';

/** PlotScale 组件的 React 作者属性 */
export type PlotScaleProps = InputPlotScale;

/** 位置比例尺声明组件 */
export const PlotScale: FC<PlotScaleProps> = () => null;
PlotScale.displayName = PlotDisplayName.PlotScale;
