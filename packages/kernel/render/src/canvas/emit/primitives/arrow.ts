import { getPathArrowPlacement } from '@retikz/core';
import type { CompiledArrowEnd, PathPrimitive } from '@retikz/core';

import type { CanvasDrawContext, CanvasDrawRuntime } from '../_shared';

/** 按 SVG `<marker>` 的 `markerUnits=strokeWidth` 与非等比拉伸语义在路径端点沿切线绘制端头箭头 */
export const drawPathArrows = (
  runtime: CanvasDrawRuntime,
  primitive: PathPrimitive,
  context: CanvasDrawContext,
): void => {
  const { arrowStart, arrowEnd } = primitive;
  if (arrowStart === undefined && arrowEnd === undefined) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;

  const { context2d, tracker, drawPrimitive } = runtime.state;
  const markerContext: CanvasDrawContext = {
    hostId: context.hostId,
    isResourceContent: true,
    contextStroke: primitive.stroke,
  };

  const drawArrowEnd = (spec: CompiledArrowEnd, end: 'start' | 'end'): void => {
    const placement = getPathArrowPlacement(primitive.commands, end);
    if (!placement) return;

    const scaleX = (spec.markerWidth * strokeWidth) / spec.baseSize;
    const scaleY = (spec.markerHeight * strokeWidth) / spec.baseSize;
    const refY = spec.baseSize / 2;

    tracker.withScope(() => {
      if (spec.opacity !== undefined && spec.opacity !== 1) context2d.globalAlpha *= spec.opacity;
      // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin / lineWidth
      tracker.setLineCap('butt');
      tracker.setLineJoin('miter');
      tracker.setLineWidth(1);
      // ⚡直接按 marker 放置变换推入上下文，省去构造 Transform 数组与弧度/角度往返换算
      context2d.translate(placement.vertex[0], placement.vertex[1]);
      context2d.rotate(placement.angle);
      context2d.scale(scaleX, scaleY);
      context2d.translate(-spec.refX, -refY);

      for (const child of spec.marker) drawPrimitive(runtime, child, markerContext);
    });
  };

  if (arrowStart !== undefined) drawArrowEnd(arrowStart, 'start');
  if (arrowEnd !== undefined) drawArrowEnd(arrowEnd, 'end');
};
