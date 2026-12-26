import { calculateArrowMarkerTransforms, getPathArrowPlacement } from '@retikz/core';
import type { PathPrimitive } from '@retikz/core';

import type { CanvasDrawState } from '../paint';
import { applyTransforms } from './path';

/** 按 SVG `<marker>` 的 `markerUnits=strokeWidth` 与非等比拉伸语义在路径端点沿切线绘制端头箭头 */
export const drawPathArrows = (state: CanvasDrawState, primitive: PathPrimitive): void => {
  if (!primitive.arrowStart && !primitive.arrowEnd) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;

  const { ctx } = state;
  for (const [spec, end] of [
    [primitive.arrowStart, 'start'],
    [primitive.arrowEnd, 'end'],
  ] as const) {
    if (!spec) continue;
    const placement = getPathArrowPlacement(primitive.commands, end);
    if (!placement) continue;

    ctx.save();
    try {
      if (spec.opacity !== undefined) ctx.globalAlpha *= spec.opacity;
      // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      applyTransforms(ctx, calculateArrowMarkerTransforms(spec, placement, strokeWidth));

      const markerState: CanvasDrawState = {
        ...state,
        options: { ...state.options, isResourceContent: true, contextStroke: primitive.stroke },
      };
      for (const child of spec.marker) state.drawPrimitive(markerState, child);
    } finally {
      ctx.restore();
    }
  }
};
