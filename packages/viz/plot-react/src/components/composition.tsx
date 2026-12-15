import type { ScaffoldTrack, InputPlotFacet, InputPlotScaffold } from '@retikz/plot-vanilla';
import type { FC, ReactNode } from 'react';

import { PlotDisplayName } from '../display-name';

/** 声明按行、列划分的分面及其共享子图内容 */
export type PlotFacetProps = InputPlotFacet & {
  /** 由 Plot 收集器展开的分面子声明 */
  children?: ReactNode;
};

/** 声明共享坐标骨架及其中的轨道 */
export type PlotScaffoldProps = Omit<InputPlotScaffold, 'tracks'> & {
  /** 直接提供的轨道输入，与子声明一起交给 Plot 组合解析 */
  tracks?: InputPlotScaffold['tracks'];
  /** 共享骨架内的轨道及子声明 */
  children?: ReactNode;
};

/** 声明共享骨架中的单条轨道及其子内容 */
export type PlotTrackProps = ScaffoldTrack & {
  /** 由 Plot 收集器解析的轨道子声明 */
  children?: ReactNode;
};

/** 分面布局声明组件 */
export const PlotFacet: FC<PlotFacetProps> = () => null;
PlotFacet.displayName = PlotDisplayName.PlotFacet;

/** 共享轨道骨架声明组件 */
export const PlotScaffold: FC<PlotScaffoldProps> = () => null;
PlotScaffold.displayName = PlotDisplayName.PlotScaffold;

/** 共享骨架中的轨道声明组件 */
export const PlotTrack: FC<PlotTrackProps> = () => null;
PlotTrack.displayName = PlotDisplayName.PlotTrack;
