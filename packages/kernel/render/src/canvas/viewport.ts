import type { BoundsRect } from '@retikz/math';

/** Canvas 宿主没有提供有效像素比时按 1:1 绘制 */
export const getCanvasPixelRatio = (ratio: number | undefined): number =>
  ratio !== undefined && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;

/** 计算场景坐标到 Canvas `setTransform` 的 6 元仿射矩阵（按宽高最小缩放比居中适配并乘以 `devicePixelRatio`） */
export const sceneFitMatrix = (
  layout: BoundsRect,
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
): [number, number, number, number, number, number] => {
  const scale = Math.min(cssWidth / layout.width, cssHeight / layout.height);
  const offsetX = (cssWidth - layout.width * scale) / 2;
  const offsetY = (cssHeight - layout.height * scale) / 2;

  return [
    devicePixelRatio * scale,
    0,
    0,
    devicePixelRatio * scale,
    (offsetX - layout.x * scale) * devicePixelRatio,
    (offsetY - layout.y * scale) * devicePixelRatio,
  ];
};

/** 颜色归一器工厂：懒建并复用 scratch 2D 上下文经 `fillStyle` 往返归一 CSS 颜色；用黑白双哨兵识别非法色并原样退回，无 canvas 环境时原样返回 */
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
