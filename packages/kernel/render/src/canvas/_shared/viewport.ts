import type { Scene } from '@retikz/core';
import { assertPositiveNumber } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import { calculateMeetFit } from '../../_shared';
import { RetikzRenderError } from '../../error';
import type { RetikzRenderErrorCode } from '../../error';

type CanvasValidationErrorTarget = {
  /** 抛出错误的前缀方法名 */
  owner: string;
  /** 对应的渲染错误码 */
  code: RetikzRenderErrorCode;
};

/** 校验画布或布局尺寸为正有限数，不合法时按宿主错误码抛出 `RetikzRenderError` */
export const assertCanvasPositiveNumber = (name: string, value: number, target: CanvasValidationErrorTarget): void =>
  assertPositiveNumber(
    value,
    name,
    () => new RetikzRenderError(target.code, `${target.owner}: ${name} must be a positive finite number.`),
  );

/** 校验场景布局边界的原点有限且宽高为正有限数 */
export const assertCanvasSceneLayout = (scene: Scene, target: CanvasValidationErrorTarget): void => {
  if (!Number.isFinite(scene.layout.x)) {
    throw new RetikzRenderError(target.code, `${target.owner}: scene.layout.x must be a finite number.`);
  }
  if (!Number.isFinite(scene.layout.y)) {
    throw new RetikzRenderError(target.code, `${target.owner}: scene.layout.y must be a finite number.`);
  }
  assertCanvasPositiveNumber('scene.layout.width', scene.layout.width, target);
  assertCanvasPositiveNumber('scene.layout.height', scene.layout.height, target);
};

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
