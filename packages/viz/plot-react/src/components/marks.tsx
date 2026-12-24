import type { IRPlotLinkStep } from '@retikz/plot';
import type {
  InputPlotDatumLabel,
  InputPlotIntervalMark,
  InputPlotLinkMark,
  InputPlotPathMark,
  InputPlotPointMark,
} from '@retikz/plot-vanilla';
import type { FC, ReactNode } from 'react';

import { PlotDisplayName } from '../display-name';

type ReactLinkChildren<TMark> = TMark extends { children: Array<IRPlotLinkStep> }
  ? Omit<TMark, 'children'> & { children: ReactNode }
  : TMark;

/** PathMark 组件的 React 作者属性 */
export type PathMarkProps = InputPlotPathMark;

/** LinkMark 组件的 React 作者属性 */
export type LinkMarkProps = ReactLinkChildren<InputPlotLinkMark>;

/** PlotLinkStep 组件的 React 作者属性 */
export type PlotLinkStepProps = IRPlotLinkStep;

/** PointMark 组件的 React 作者属性 */
export type PointMarkProps = InputPlotPointMark;

/** IntervalMark 组件的 React 作者属性 */
export type IntervalMarkProps = InputPlotIntervalMark;

/** 数据标签声明的 React 作者属性 */
export type DatumLabelProps = InputPlotDatumLabel;

/** 声明数据绑定连接步骤，供 `LinkMark` 收集组装 */
export const PlotLinkStep: FC<PlotLinkStepProps> = () => null;
PlotLinkStep.displayName = PlotDisplayName.PlotLinkStep;

/** 路径图层声明组件 */
export const PathMark: FC<PathMarkProps> = () => null;
PathMark.displayName = PlotDisplayName.PathMark;

/** 连接与构造路径图层声明组件 */
export const LinkMark: FC<LinkMarkProps> = () => null;
LinkMark.displayName = PlotDisplayName.LinkMark;

/** 散点或文本图层声明组件 */
export const PointMark: FC<PointMarkProps> = () => null;
PointMark.displayName = PlotDisplayName.PointMark;

/** 区间图层声明组件 */
export const IntervalMark: FC<IntervalMarkProps> = () => null;
IntervalMark.displayName = PlotDisplayName.IntervalMark;
