import type { TextPrimitive } from '@retikz/core';

import { calculateFirstLineDy } from '../../../_shared';
import type { CanvasDrawRuntime, CanvasDrawStore } from '../_shared';
import { resolveColor } from '../paint';

/** ⚡直接按字段拼接字体串并复用单目标最近一次结果，避免每文本构造数组与 filter/join */
const resolveFont = (
  cache: CanvasDrawStore['fontCache'],
  fontStyle: string | undefined,
  fontWeight: string | number | undefined,
  fontSize: number,
  fontFamily: string | undefined,
): string => {
  if (
    cache.value !== undefined &&
    cache.size === fontSize &&
    cache.family === fontFamily &&
    cache.weight === fontWeight &&
    cache.style === fontStyle
  ) {
    return cache.value;
  }

  const resolvedFontFamily = typeof fontFamily === 'string' && fontFamily.trim().length > 0 ? fontFamily : 'sans-serif';
  let font = '';
  if (fontStyle !== undefined && fontStyle !== '') font += `${fontStyle} `;
  if (fontWeight !== undefined && fontWeight !== '') font += `${fontWeight} `;
  font += `${fontSize}px ${resolvedFontFamily}`;

  cache.style = fontStyle;
  cache.weight = fontWeight;
  cache.size = fontSize;
  cache.family = fontFamily;
  cache.value = font;
  return font;
};

/** 在当前 Canvas 上下文中绘制多行文本图元，支持行级字号、字体、颜色与不透明度覆盖 */
export const drawText = (runtime: CanvasDrawRuntime, primitive: TextPrimitive): void => {
  const { context2d, tracker } = runtime.state;
  const { options } = runtime.env;
  const { fontCache } = runtime.store;
  tracker.setFont(
    resolveFont(fontCache, primitive.fontStyle, primitive.fontWeight, primitive.fontSize, primitive.fontFamily),
  );
  tracker.setTextAlign(primitive.align === 'middle' ? 'center' : primitive.align);
  tracker.setTextBaseline(primitive.baseline);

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
  if (baseFill !== undefined) tracker.setFillStyle(baseFill);

  const offset = calculateFirstLineDy(primitive);
  const { lines, x, y, lineHeight } = primitive;
  // ⚡以普通索引循环替代 forEach 与无覆盖行的内层闭包，跳过恒等 line.opacity=1 作用域
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const hasOpacity = line.opacity !== undefined && line.opacity !== 1;
    const hasFontOverride =
      line.fontSize !== undefined ||
      line.fontFamily !== undefined ||
      line.fontWeight !== undefined ||
      line.fontStyle !== undefined;
    const hasFillOverride = line.fill !== undefined;
    const lineY = y + (index === 0 ? offset : offset + index * lineHeight);

    if (!hasOpacity && !hasFontOverride && !hasFillOverride) {
      if (baseFill !== undefined) context2d.fillText(line.text, x, lineY);
      continue;
    }

    tracker.withScope(() => {
      if (hasOpacity) context2d.globalAlpha *= line.opacity!;
      if (hasFontOverride) {
        tracker.setFont(
          resolveFont(
            fontCache,
            line.fontStyle ?? primitive.fontStyle,
            line.fontWeight ?? primitive.fontWeight,
            line.fontSize ?? primitive.fontSize,
            line.fontFamily ?? primitive.fontFamily,
          ),
        );
      }

      let effectiveFill = baseFill;
      if (hasFillOverride) {
        if (line.fill === 'none') {
          effectiveFill = undefined;
        } else {
          const resolved = resolveColor(line.fill, options);
          effectiveFill = resolved === undefined || resolved === 'none' ? undefined : resolved;
        }
        if (effectiveFill !== undefined) tracker.setFillStyle(effectiveFill);
      }
      if (effectiveFill !== undefined) {
        context2d.fillText(line.text, x, lineY);
      }
    });
  }
};
