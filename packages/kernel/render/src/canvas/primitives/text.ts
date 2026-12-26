import type { TextPrimitive } from '@retikz/core';

import { firstLineDy } from '../../_shared';
import { resolveColor } from '../paint';
import type { SceneDrawOptions } from '../paint';

type CanvasFontSpec = {
  fontSize: number;
  fontFamily?: string;
  fontWeight?: string | number;
  fontStyle?: string;
};

const buildFont = (spec: CanvasFontSpec, options: SceneDrawOptions): string => {
  const resolvedFontFamily =
    typeof spec.fontFamily === 'string' && spec.fontFamily.trim().length > 0
      ? spec.fontFamily
      : typeof options.defaultFontFamily === 'string' && options.defaultFontFamily.trim().length > 0
        ? options.defaultFontFamily
        : 'sans-serif';

  return [spec.fontStyle, spec.fontWeight, `${spec.fontSize}px`, resolvedFontFamily]
    .filter(part => part !== undefined && part !== '')
    .join(' ');
};

/** 在当前 Canvas 上下文中绘制多行文本图元，支持行级字号、字体、颜色与不透明度覆盖 */
export const drawText = (ctx: CanvasRenderingContext2D, primitive: TextPrimitive, options: SceneDrawOptions): void => {
  ctx.font = buildFont(primitive, options);
  ctx.textAlign = primitive.align === 'middle' ? 'center' : primitive.align;
  ctx.textBaseline = primitive.baseline;

  // 确定 fill 基线：缺省 #000（与 SVG 文本省略 fill 时的默认黑一致），避免继承上一个图元残留的脏 fillStyle
  ctx.fillStyle = '#000000';
  if (primitive.fill !== undefined && primitive.fill !== 'none') {
    ctx.fillStyle = resolveColor(primitive.fill, options) ?? primitive.fill;
  }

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
      if (line.opacity !== undefined) ctx.globalAlpha *= line.opacity;
      if (
        line.fontSize !== undefined ||
        line.fontFamily !== undefined ||
        line.fontWeight !== undefined ||
        line.fontStyle !== undefined
      ) {
        ctx.font = buildFont(
          {
            fontSize: line.fontSize ?? primitive.fontSize,
            fontFamily: line.fontFamily ?? primitive.fontFamily,
            fontWeight: line.fontWeight ?? primitive.fontWeight,
            fontStyle: line.fontStyle ?? primitive.fontStyle,
          },
          options,
        );
      }

      if (line.fill !== undefined && line.fill !== 'none') {
        ctx.fillStyle = resolveColor(line.fill, options) ?? line.fill;
      }
      if ((line.fill ?? primitive.fill) !== 'none') {
        ctx.fillText(
          line.text,
          primitive.x,
          primitive.y + (index === 0 ? offset : offset + index * primitive.lineHeight),
        );
      }
    };

    if (shouldRestore) {
      ctx.save();
      try {
        drawLine();
      } finally {
        ctx.restore();
      }
    } else {
      drawLine();
    }
  });
};
