import type { TextPrimitive } from '@retikz/core';

import { firstLineDy } from '../../../_shared';
import type { DrawOptions } from '../_shared';
import { resolveColor } from '../paint';

type CanvasFontSpec = {
  fontSize: number;
  fontFamily?: string;
  fontWeight?: string | number;
  fontStyle?: string;
};

const buildFont = (spec: CanvasFontSpec, defaultFontFamily: string | undefined): string => {
  const resolvedFontFamily =
    typeof spec.fontFamily === 'string' && spec.fontFamily.trim().length > 0
      ? spec.fontFamily
      : typeof defaultFontFamily === 'string' && defaultFontFamily.trim().length > 0
        ? defaultFontFamily
        : 'sans-serif';

  return [spec.fontStyle, spec.fontWeight, `${spec.fontSize}px`, resolvedFontFamily]
    .filter(part => part !== undefined && part !== '')
    .join(' ');
};

/** 在当前 Canvas 上下文中绘制多行文本图元，支持行级字号、字体、颜色与不透明度覆盖 */
export const drawText = (context2d: CanvasRenderingContext2D, primitive: TextPrimitive, options: DrawOptions): void => {
  context2d.font = buildFont(primitive, options.defaultFontFamily);
  context2d.textAlign = primitive.align === 'middle' ? 'center' : primitive.align;
  context2d.textBaseline = primitive.baseline;

  // 确定 fill 基线：缺省 #000（与 SVG 文本省略 fill 时的默认黑一致），避免继承上一个图元残留的脏 fillStyle
  let baseFill: string | undefined = '#000000';
  if (primitive.fill !== undefined) {
    if (primitive.fill === 'none') {
      baseFill = undefined;
    } else {
      const resolved = resolveColor(primitive.fill, options);
      baseFill = resolved === undefined || resolved === 'none' ? undefined : resolved;
    }
  }
  if (baseFill !== undefined) context2d.fillStyle = baseFill;

  const offset = firstLineDy(primitive);
  primitive.lines.forEach((line, index) => {
    const shouldRestore =
      line.opacity !== undefined ||
      line.fontSize !== undefined ||
      line.fontFamily !== undefined ||
      line.fontWeight !== undefined ||
      line.fontStyle !== undefined ||
      line.fill !== undefined;
    const drawLine = (): void => {
      if (line.opacity !== undefined) context2d.globalAlpha *= line.opacity;
      if (
        line.fontSize !== undefined ||
        line.fontFamily !== undefined ||
        line.fontWeight !== undefined ||
        line.fontStyle !== undefined
      ) {
        context2d.font = buildFont(
          {
            fontSize: line.fontSize ?? primitive.fontSize,
            fontFamily: line.fontFamily ?? primitive.fontFamily,
            fontWeight: line.fontWeight ?? primitive.fontWeight,
            fontStyle: line.fontStyle ?? primitive.fontStyle,
          },
          options.defaultFontFamily,
        );
      }

      let effectiveFill = baseFill;
      if (line.fill !== undefined) {
        if (line.fill === 'none') {
          effectiveFill = undefined;
        } else {
          const resolved = resolveColor(line.fill, options);
          effectiveFill = resolved === undefined || resolved === 'none' ? undefined : resolved;
        }
        if (effectiveFill !== undefined) context2d.fillStyle = effectiveFill;
      }
      if (effectiveFill !== undefined) {
        context2d.fillText(
          line.text,
          primitive.x,
          primitive.y + (index === 0 ? offset : offset + index * primitive.lineHeight),
        );
      }
    };

    if (shouldRestore) {
      context2d.save();
      try {
        drawLine();
      } finally {
        context2d.restore();
      }
    } else {
      drawLine();
    }
  });
};
