import type { ReactEmbeddableComponent, WithReactItemKey } from '@retikz/react';
import { axesInputEmbedAdapter } from '@retikz/standard-vanilla/presentation';
import type { AxesOptions } from '@retikz/standard-vanilla/presentation';
import type { FC } from 'react';

import { StandardDisplayName } from '../../display-name';

/**
 * 静态笛卡尔参考坐标轴组件 `Axes` 的属性配置
 * @description 直接对应 `@retikz/standard-vanilla/presentation` 的 `AxesOptions`，用于配置共享原点、横纵双轴长度、基线箭头、刻度、辅助网格与静态标签
 */
export type AxesProps = WithReactItemKey<AxesOptions>;

const AxesComponent: FC<AxesProps> = () => null;

/**
 * 绘制静态笛卡尔参考坐标轴的声明式 React 组件，对应 `@retikz/standard/presentation` 的 `axes` 复合图元
 * @description 支持配置共享原点与原点标签、横纵双轴的正负方向长度、端点箭头、规则或显式刻度、刻度标签以及轻量投影网格
 */
export const Axes = AxesComponent as ReactEmbeddableComponent<AxesProps>;

Axes.displayName = StandardDisplayName.Axes;
Axes.isTier2Embeddable = true;
Axes.inputEmbedAdapter = axesInputEmbedAdapter;
