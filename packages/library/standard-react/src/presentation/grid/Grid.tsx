import type { ReactEmbeddableComponent, WithReactItemKey } from '@retikz/react';
import { gridInputEmbedAdapter } from '@retikz/standard-vanilla/presentation';
import type { GridOptions } from '@retikz/standard-vanilla/presentation';
import type { FC } from 'react';

import { StandardDisplayName } from '../../display-name';

/**
 * 规则笛卡尔网格组件 `Grid` 的属性配置
 * @description 直接对应 `@retikz/standard-vanilla/presentation` 的 `GridOptions`，用于配置网格边界、横纵线间距、主网格线覆盖与可选外框
 */
export type GridProps = WithReactItemKey<GridOptions>;

const GridComponent: FC<GridProps> = () => null;

/**
 * 绘制规则笛卡尔背景网格的声明式 React 组件，对应 `@retikz/standard/presentation` 的 `grid` 复合图元
 * @description 支持通过双角点或中心点加宽高定义网格范围，并可分别配置横纵网格线间距、对齐基准、主网格线以及外框绘制顺序
 */
export const Grid = GridComponent as ReactEmbeddableComponent<GridProps>;

Grid.displayName = StandardDisplayName.Grid;
Grid.isTier2Embeddable = true;
Grid.inputEmbedAdapter = gridInputEmbedAdapter;
