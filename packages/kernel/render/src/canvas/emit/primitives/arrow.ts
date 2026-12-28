import { calculateArrowMarkerTransforms, getPathArrowPlacement } from '@retikz/core';
import type { PathPrimitive } from '@retikz/core';

import type { CanvasDrawRuntime } from '../_shared';
import { applyTransforms } from './transform';

/** 按 SVG `<marker>` 的 `markerUnits=strokeWidth` 与非等比拉伸语义在路径端点沿切线绘制端头箭头 */
export const drawPathArrows = (runtime: CanvasDrawRuntime, primitive: PathPrimitive): void => {
  if (!primitive.arrowStart && !primitive.arrowEnd) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;

  const { context2d, state } = runtime;
  for (const [spec, end] of [
    [primitive.arrowStart, 'start'],
    [primitive.arrowEnd, 'end'],
  ] as const) {
    if (!spec) continue;
    const placement = getPathArrowPlacement(primitive.commands, end);
    if (!placement) continue;

    state.withScope(() => {
      if (spec.opacity !== undefined) context2d.globalAlpha *= spec.opacity;
      // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin / lineWidth
      state.setLineCap('butt');
      state.setLineJoin('miter');
      state.setLineWidth(1);
      applyTransforms(context2d, calculateArrowMarkerTransforms(spec, placement, strokeWidth));

      const markerRuntime: CanvasDrawRuntime = {
        ...runtime,
        isResourceContent: true,
        contextStroke: primitive.stroke,
      };
      for (const child of spec.marker) runtime.drawPrimitive(markerRuntime, child);
    });
  }
};
