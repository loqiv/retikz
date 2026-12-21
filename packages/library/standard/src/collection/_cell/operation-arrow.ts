import type { IRPath } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';
import type { input } from 'zod';

import { resolveOpenBorderStyle } from './resolve';
import type { OperationArrowSchema } from './schema';

/** 根据操作箭头配置与折线顶点生成带末端箭头的 `IRPath`，未指定的描边、线宽与填充回退至默认边框样式 */
export const createOperationArrow = (config: input<typeof OperationArrowSchema>, points: Array<Position>): IRPath => {
  const options = typeof config === 'object' ? config : {};
  return {
    type: 'path',
    style: resolveOpenBorderStyle(options.style),
    arrow: { end: { ...options.arrowDetail } },
    children: points.map((point, index) => ({ type: 'step', kind: index === 0 ? 'move' : 'line', to: point })),
  };
};

/** 返回线性排列方向在画布坐标系（右正 X、下正 Y）下的单位方向向量 `[dx, dy]` */
export const linearDirectionVector = (direction: 'up' | 'down' | 'left' | 'right'): Vector2 => {
  switch (direction) {
    case 'up':
      return [0, -1];
    case 'down':
      return [0, 1];
    case 'left':
      return [-1, 0];
    case 'right':
      return [1, 0];
  }
};
