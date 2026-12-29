import { getPathArrowPlacement } from '@retikz/core';
import type { CompiledArrowEnd, PathPrimitive } from '@retikz/core';

import type { CanvasDrawRuntime } from '../_shared';

const drawArrowEnd = (
  runtime: CanvasDrawRuntime,
  primitive: PathPrimitive,
  spec: CompiledArrowEnd,
  end: 'start' | 'end',
  strokeWidth: number,
): void => {
  const placement = getPathArrowPlacement(primitive.commands, end);
  if (!placement) return;

  const { context2d, state } = runtime;
  const scaleX = (spec.markerWidth * strokeWidth) / spec.baseSize;
  const scaleY = (spec.markerHeight * strokeWidth) / spec.baseSize;
  const refY = spec.baseSize / 2;

  state.withScope(() => {
    if (spec.opacity !== undefined && spec.opacity !== 1) context2d.globalAlpha *= spec.opacity;
    // marker 在独立坐标系渲染（如 SVG defs marker），描边样式不继承 path 的 lineCap / lineJoin / lineWidth
    state.setLineCap('butt');
    state.setLineJoin('miter');
    state.setLineWidth(1);
    // ⚡直接按 marker 放置变换推入上下文，省去构造 Transform 数组与弧度/角度往返换算
    context2d.translate(placement.vertex[0], placement.vertex[1]);
    context2d.rotate(placement.angle);
    context2d.scale(scaleX, scaleY);
    context2d.translate(-spec.refX, -refY);

    // ⚡原地保存恢复资源标记与继承描边色，避免每箭头浅拷贝 runtime
    const prevIsResourceContent = runtime.isResourceContent;
    const prevContextStroke = runtime.contextStroke;
    runtime.isResourceContent = true;
    runtime.contextStroke = primitive.stroke;
    try {
      for (const child of spec.marker) runtime.drawPrimitive(runtime, child);
    } finally {
      runtime.isResourceContent = prevIsResourceContent;
      runtime.contextStroke = prevContextStroke;
    }
  });
};

/** 按 SVG `<marker>` 的 `markerUnits=strokeWidth` 与非等比拉伸语义在路径端点沿切线绘制端头箭头 */
export const drawPathArrows = (runtime: CanvasDrawRuntime, primitive: PathPrimitive): void => {
  const { arrowStart, arrowEnd } = primitive;
  if (arrowStart === undefined && arrowEnd === undefined) return;

  const strokeWidth = primitive.strokeWidth ?? 1;
  if (!(strokeWidth > 0)) return;

  if (arrowStart !== undefined) drawArrowEnd(runtime, primitive, arrowStart, 'start', strokeWidth);
  if (arrowEnd !== undefined) drawArrowEnd(runtime, primitive, arrowEnd, 'end', strokeWidth);
};
