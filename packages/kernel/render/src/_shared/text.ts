import type { TextPrimitive } from '@retikz/core';

/** 计算多行文本块首行相对垂直对齐锚点的纵向偏移，供 SVG 与 Canvas 统一基线定位 */
export const calculateFirstLineDy = (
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
