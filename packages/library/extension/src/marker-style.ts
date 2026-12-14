import type { MarkEmitContext } from '@retikz/core';

/** 箭头和路径标记共用的图元外观；填充规则仅在支持它的路径上投影 */
export const markerStyleOf = (context: MarkEmitContext) => ({
  fill: context.fill,
  stroke: context.stroke,
  strokeWidth: context.strokeWidth,
  fillOpacity: context.fillOpacity,
  strokeOpacity: context.strokeOpacity,
  blendMode: context.blendMode,
  shadow: context.shadow,
  dashPattern: context.dashPattern,
  dashOffset: context.dashOffset,
  lineCap: context.lineCap,
  lineJoin: context.lineJoin,
});
