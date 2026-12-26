import type { BoundsRect } from '@retikz/math';

import { calculateMeetFit, getCanvasPixelRatio } from '../_shared';

export { getCanvasPixelRatio };

/** 计算场景坐标到 Canvas `setTransform` 的 6 元仿射矩阵（按宽高最小缩放比居中适配并乘以 `devicePixelRatio`） */
export const sceneFitMatrix = (
  layout: BoundsRect,
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
): [number, number, number, number, number, number] => {
  const { scale, offsetX, offsetY } = calculateMeetFit(layout, cssWidth, cssHeight);

  return [
    devicePixelRatio * scale,
    0,
    0,
    devicePixelRatio * scale,
    (offsetX - layout.x * scale) * devicePixelRatio,
    (offsetY - layout.y * scale) * devicePixelRatio,
  ];
};

/** 懒建并复用临时 2D 上下文，通过 `fillStyle` 往返将 CSS 颜色归一化为标准色串；无画布环境或非法色串原样返回 */
export const createCssColorNormalizer = (
  createScratchContext: () => CanvasRenderingContext2D | null,
): ((color: string) => string) => {
  let scratch: CanvasRenderingContext2D | null | undefined;
  return (color: string): string => {
    if (scratch === undefined) scratch = createScratchContext();
    if (!scratch) return color;

    scratch.fillStyle = '#000';
    scratch.fillStyle = color;
    const onBlack = scratch.fillStyle;
    scratch.fillStyle = '#fff';
    scratch.fillStyle = color;
    const onWhite = scratch.fillStyle;

    return onBlack === onWhite && typeof onBlack === 'string' ? onBlack : color;
  };
};
