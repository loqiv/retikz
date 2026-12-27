import { calculateArrowMarkerTransforms, getPathArrowPlacement } from '@retikz/core';
import type { PathPrimitive } from '@retikz/core';

import type { CanvasDrawRuntime } from '../_shared';
import { applyTransforms } from './transform';

/** 按 SVG `<marker>` 的 `markerUnits=strokeWidth` 与非等比拉伸语义在路径端点沿切线绘制端头箭头 */
export const drawPathArrows = (runtime: CanvasDrawRuntime, primitive: PathPrimitive): void => {
  if (!primitive.arrowStart && !primitive.arrowEnd) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;

  const { context2d } = runtime;
  for (const [spec, end] of [
    [primitive.arrowStart, 'start'],
    [primitive.arrowEnd, 'end'],
  ] as const) {
    if (!spec) continue;
    const placement = getPathArrowPlacement(primitive.commands, end);
    if (!placement) continue;

    context2d.save();
    try {
      if (spec.opacity !== undefined) context2d.globalAlpha *= spec.opacity;
      // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin / lineWidth
      context2d.lineCap = 'butt';
      context2d.lineJoin = 'miter';
      context2d.lineWidth = 1;
      applyTransforms(context2d, calculateArrowMarkerTransforms(spec, placement, strokeWidth));

      const markerRuntime: CanvasDrawRuntime = {
        ...runtime,
        isResourceContent: true,
        contextStroke: primitive.stroke,
      };
      for (const child of spec.marker) runtime.drawPrimitive(markerRuntime, child);
    } finally {
      context2d.restore();
    }
  }
};
