import type { IRPlotPathStep } from '@retikz/plot';
import type {
  InputPlotDatumLabel,
  InputPlotIntervalMark,
  InputPlotPathMark,
  InputPlotPointMark,
} from '@retikz/plot-vanilla';
import type { FC, ReactNode } from 'react';

import { PlotDisplayName } from '../display-name';

type ReactPathChildren<TMark> = TMark extends { children: Array<IRPlotPathStep> }
  ? Omit<TMark, 'children'> & { children: ReactNode }
  : TMark;

/** PathMark 组件的 React 作者属性 */
export type PathMarkProps = ReactPathChildren<InputPlotPathMark>;

/** PlotPathStep 组件的 React 作者属性 */
export type PlotPathStepProps = IRPlotPathStep;

/** PointMark 组件的 React 作者属性 */
export type PointMarkProps = InputPlotPointMark;

/** IntervalMark 组件的 React 作者属性 */
export type IntervalMarkProps = InputPlotIntervalMark;

/** 数据标签声明的 React 作者属性 */
export type DatumLabelProps = InputPlotDatumLabel;

/** 声明数据绑定路径步骤，供 `PathMark` 收集组装 */
export const PlotPathStep: FC<PlotPathStepProps> = () => null;
PlotPathStep.displayName = PlotDisplayName.PlotPathStep;

/** 路径图层声明组件 */
export const PathMark: FC<PathMarkProps> = () => null;
PathMark.displayName = PlotDisplayName.PathMark;

/** 散点或文本图层声明组件 */
export const PointMark: FC<PointMarkProps> = () => null;
PointMark.displayName = PlotDisplayName.PointMark;

/** 区间图层声明组件 */
export const IntervalMark: FC<IntervalMarkProps> = () => null;
IntervalMark.displayName = PlotDisplayName.IntervalMark;
