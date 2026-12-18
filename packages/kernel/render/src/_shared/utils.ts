import type { TextPrimitive } from '@retikz/core';

/** 补齐宿主的默认数值尺寸；省略一轴时保留场景的固有宽高比 */
export const calculateDisplaySize = (
  layout: Readonly<{ width: number; height: number }>,
  width?: number,
  height?: number,
): { width: number; height: number } => {
  const intrinsicWidth = layout.width > 0 ? layout.width : 1;
  const intrinsicHeight = layout.height > 0 ? layout.height : 1;
  return {
    width: width ?? (height === undefined ? intrinsicWidth : (height * intrinsicWidth) / intrinsicHeight),
    height: height ?? (width === undefined ? intrinsicHeight : (width * intrinsicHeight) / intrinsicWidth),
  };
};

/** 计算多行文本块首行相对锚点的纵向偏移（SVG 与 Canvas 共用）：`middle` 为 `-(n - 1) / 2 * lineHeight`，`bottom` 为 `-(n - 1) * lineHeight`，其余为 `0` */
export const firstLineDy = (
  text: Pick<TextPrimitive, 'baseline' | 'lineHeight'> & { lines: { length: number } },
): number => {
  const n = text.lines.length;
  switch (text.baseline) {
    case 'middle':
      return (-(n - 1) / 2) * text.lineHeight;
    case 'bottom':
      return -(n - 1) * text.lineHeight;
    default:
      return 0;
  }
};
