import type { HydrationEventProps, ReactEmbeddableComponent, WithReactItemKey } from '@retikz/react';
import { ribbonInputEmbedAdapter } from '@retikz/standard-vanilla/ribbon';
import type { RibbonOptions } from '@retikz/standard-vanilla/ribbon';

import { stripHydrationEventProps } from '../_shared';
import { StandardDisplayName } from '../display-name';

/** 用 `itemKey` 指定流带的 IR 身份，并通过 React 事件属性绑定交互 */
export type RibbonProps = WithReactItemKey<RibbonOptions> & HydrationEventProps;

/**
 * 沿局部坐标关键点绘制一条可变宽的流带
 * @description 通过 `start` 和 `end` 配置断面，通过 `label` 添加沿带或端点标签。绑定事件时需指定 `id`
 */
export const Ribbon: ReactEmbeddableComponent<RibbonProps> = Object.assign(() => null, {
  displayName: StandardDisplayName.Ribbon,
  isTier2Embeddable: true as const,
  inputEmbedAdapter: ribbonInputEmbedAdapter,
  createInputEmbedProps: stripHydrationEventProps,
});
