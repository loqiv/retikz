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

/**
 * 计算多行文本块首行相对锚点的纵向偏移（SVG `tspan` 与 Canvas 共享口径）
 * @description 以 `text.lines.length` 为行数，`middle` 返回 `-(行数 - 1) / 2 * lineHeight`（向上偏移），`bottom` 返回 `-(行数 - 1) * lineHeight`，`top` 与 `alphabetic` 返回 `0`
 * @param text 包含基线、行高与行数的文本图元信息
 * @returns 首行相对锚点的纵向偏移量
 */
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
