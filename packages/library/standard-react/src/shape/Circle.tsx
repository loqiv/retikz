import type { HydrationEventProps, ReactEmbeddableComponent, WithReactItemKey } from '@retikz/react';
import type { CircleOptions } from '@retikz/standard-vanilla/shape';
import { circleInputEmbedAdapter } from '@retikz/standard-vanilla/shape';
import type { FC } from 'react';

import { stripHydrationEventProps } from '../_shared';
import { StandardDisplayName } from '../display-name';

/**
 * 圆形组件 `Circle` 的属性配置
 * @description 合并 `@retikz/standard-vanilla/shape` 的 `CircleOptions` 几何样式输入与 `@retikz/react` 的宿主交互事件，并允许指定路径 `id`；支持圆心与半径、圆心与直径、直径两端点、对角点及边界盒五种互斥几何写法
 */
export type CircleProps = WithReactItemKey<CircleOptions> &
  HydrationEventProps & {
    /** 显式指定的图形路径标识，用于锚点引用、连线定位或事件关联 */
    id?: string;
  };

const CircleComponent: FC<CircleProps> = () => null;

/**
 * 绘制圆形或局部圆弧的声明式 React 组件，对应 `@retikz/standard/shape` 的 `circle` 复合图元
 * @description 省略角度字段时绘制完整圆形，在 `startAngle`、`endAngle` 与 `sweepAngle` 中恰好提供两项时绘制局部圆弧并支持通过 `closed` 控制闭合方式，同时支持宿主交互事件
 */
export const Circle = CircleComponent as ReactEmbeddableComponent<CircleProps>;
Circle.displayName = StandardDisplayName.Circle;
Circle.isTier2Embeddable = true;
Circle.inputEmbedAdapter = circleInputEmbedAdapter;
Circle.createInputEmbedProps = stripHydrationEventProps;
