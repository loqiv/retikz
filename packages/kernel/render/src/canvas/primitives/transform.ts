import type { Transform } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';

/** 在当前 Canvas 变换上叠加平移、旋转或缩放，不保存或恢复上下文 */
export const applyTransform = (context2d: CanvasRenderingContext2D, transform: Transform): void => {
  switch (transform.kind) {
    case 'translate':
      context2d.translate(transform.x, transform.y);
      break;
    case 'rotate':
      if (transform.cx !== undefined || transform.cy !== undefined) {
        const cx = transform.cx ?? 0;
        const cy = transform.cy ?? 0;
        context2d.translate(cx, cy);
        context2d.rotate(transform.degrees * DEG_TO_RAD);
        context2d.translate(-cx, -cy);
      } else {
        context2d.rotate(transform.degrees * DEG_TO_RAD);
      }
      break;
    case 'scale':
      context2d.scale(transform.x, transform.y ?? transform.x);
      break;
  }
};

/** 按顺序在当前 Canvas 变换上叠加一组变换 */
export const applyTransforms = (
  context2d: CanvasRenderingContext2D,
  transforms: ReadonlyArray<Transform> | undefined,
): void => {
  if (transforms === undefined) return;
  for (const transform of transforms) applyTransform(context2d, transform);
};
