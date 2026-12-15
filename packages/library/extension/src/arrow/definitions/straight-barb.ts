import type { CoreDependencyProvider } from '@retikz/core';
import { defineArrow } from '@retikz/core';

import { markerStyleOf } from '../../marker-style';
import { BuiltinExtensionArrowName } from '../constants';

/**
 * 开放直线倒钩箭头定义（`straightBarb`）
 * @description 由两条交汇于尖端的无填充描边折线构成开放 V 形箭头，连线直接延伸并衔接到尖端顶点处
 */
export const straightBarbArrowDefinition = defineArrow({
  name: BuiltinExtensionArrowName.StraightBarb,
  isHollow: true,
  backX: 1,
  lineContactX: 9,
  tipX: 9,
  emit: context => [
    {
      type: 'path',
      commands: [
        { kind: 'move', to: [1, 1] },
        { kind: 'line', to: [9, 5] },
        { kind: 'line', to: [1, 9] },
      ],
      ...markerStyleOf(context),
      fill: 'none',
    },
  ],
});

/** 开放直线倒钩箭头（`straightBarb`）的静态 Core 依赖提供者，用于向 Core 注册 `straightBarbArrowDefinition` */
export const straightBarbArrowProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'arrow', name: straightBarbArrowDefinition.name }),
  makeDefinition: () => straightBarbArrowDefinition,
});
