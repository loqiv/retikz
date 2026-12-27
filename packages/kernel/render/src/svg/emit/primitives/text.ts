import type { TextPrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import { firstLineDy } from '../../../_shared';
import { compactSvgAttrs, SvgOutputMode } from '../_shared';
import type { SvgNode, SvgStyle } from '../_shared';
import type { SvgPrimitiveBuildContext } from './shared';
import { collectActiveAnimationState, hasCssVar, isContextDependentFont, isCssWideKeyword, withStyle } from './shared';

/** 文本垂直对齐到 SVG `dominant-baseline` 的映射表 */
const DOMINANT_BASELINES = {
  top: 'text-before-edge',
  middle: 'central',
  bottom: 'text-after-edge',
  alphabetic: 'alphabetic',
} as const;

/** 相对字重关键字集合，嵌套计算依赖父级字重上下文，不可拍平或按同值省略 */
const RELATIVE_FONT_WEIGHTS: ReadonlySet<string | number> = new Set(['bolder', 'lighter']);

/** 文本节点构建结果，附带供文档级静态字体提升消费的有效字体元信息 */
export type BuiltTextNode = Readonly<{
  /** 生成的 `<text>` 描述节点 */
  node: SvgNode;
  /** 可参与文档级自动提升的有效字体族（缺省或依赖祖先时为 `undefined`） */
  hoistableFontFamily: string | undefined;
  /** 是否存在未指定或依赖祖先级联上下文的字体声明，导致全图必须放弃自动字体提升 */
  blocksAutoHoist: boolean;
}>;

/** 构建 `<text>` 节点：无覆盖/相对样式/CSS 变量回退冲突的单行文本拍平为直属文本节点，多行 `<tspan>` 按父级有效继承值省略冗余属性 */
export const buildTextNode = (
  primitive: TextPrimitive,
  context: SvgPrimitiveBuildContext,
  elementId: string | undefined,
): BuiltTextNode => {
  const isStatic = context.mode === SvgOutputMode.Static;
  const activeAnimationState = collectActiveAnimationState(primitive.animations, context);
  const hasBlockFillAnimation = activeAnimationState.hasFill;
  const paintAttr = (value: string | undefined): string | undefined =>
    value === undefined || hasCssVar(value) ? undefined : value;
  const fillOnlyStyle = (fill: string | undefined): SvgStyle | undefined =>
    fill !== undefined && hasCssVar(fill) ? { fill } : undefined;
  const normalizeFontWeight = (weight: string | number): string | number => (weight === 'normal' ? 400 : weight);
  const rootOpacity =
    primitive.opacity === 1 && !activeAnimationState.liveProperties.has(AnimationProperty.Opacity)
      ? undefined
      : primitive.opacity;
  const dominantBaseline = DOMINANT_BASELINES[primitive.baseline];

  const singleLine = primitive.lines.length === 1 ? primitive.lines[0] : undefined;
  const hasVarFallbackConflict =
    singleLine !== undefined &&
    ((hasCssVar(singleLine.fill) && primitive.fill !== undefined && singleLine.fill !== primitive.fill) ||
      (hasCssVar(singleLine.fontFamily) &&
        primitive.fontFamily !== undefined &&
        singleLine.fontFamily !== primitive.fontFamily) ||
      (hasCssVar(singleLine.fontWeight) &&
        primitive.fontWeight !== undefined &&
        singleLine.fontWeight !== primitive.fontWeight) ||
      (hasCssVar(singleLine.fontStyle) &&
        primitive.fontStyle !== undefined &&
        singleLine.fontStyle !== primitive.fontStyle));
  const hasAncestorDependentLineStyle =
    singleLine !== undefined &&
    ((singleLine.fontWeight !== undefined &&
      (RELATIVE_FONT_WEIGHTS.has(singleLine.fontWeight) ||
        isCssWideKeyword(singleLine.fontWeight) ||
        hasCssVar(singleLine.fontWeight))) ||
      isCssWideKeyword(singleLine.fill) ||
      isCssWideKeyword(singleLine.fontFamily) ||
      isCssWideKeyword(singleLine.fontStyle));
  const canFlattenSingleLine =
    singleLine !== undefined &&
    !(hasBlockFillAnimation && singleLine.fill !== undefined) &&
    !hasVarFallbackConflict &&
    !hasAncestorDependentLineStyle;

  if (canFlattenSingleLine) {
    const effectiveFill = singleLine.fill ?? primitive.fill;
    const effectiveFontFamily = singleLine.fontFamily ?? primitive.fontFamily;
    const effectiveFontWeight = singleLine.fontWeight ?? primitive.fontWeight;
    const effectiveFontStyle = singleLine.fontStyle ?? primitive.fontStyle;
    const effectiveFontBlocksHoist = isContextDependentFont(effectiveFontFamily);
    const node = withStyle(
      {
        tag: 'text',
        attrs: compactSvgAttrs({
          'data-retikz-id': elementId,
          x: primitive.x,
          y: primitive.y,
          'font-size': singleLine.fontSize ?? primitive.fontSize,
          'font-family':
            isStatic &&
            !effectiveFontBlocksHoist &&
            context.defaultFontFamily !== undefined &&
            effectiveFontFamily === context.defaultFontFamily
              ? undefined
              : effectiveFontFamily,
          'font-weight':
            isStatic && (effectiveFontWeight === 'normal' || effectiveFontWeight === 400)
              ? undefined
              : effectiveFontWeight,
          'font-style': isStatic && effectiveFontStyle === 'normal' ? undefined : effectiveFontStyle,
          'text-anchor': isStatic && primitive.align === 'start' ? undefined : primitive.align,
          'dominant-baseline': isStatic && dominantBaseline === 'alphabetic' ? undefined : dominantBaseline,
          fill: paintAttr(effectiveFill),
          'fill-opacity': isStatic && singleLine.opacity === 1 ? undefined : singleLine.opacity,
          opacity: rootOpacity,
        }),
        children: [singleLine.text],
      },
      fillOnlyStyle(effectiveFill),
    );
    return {
      node,
      hoistableFontFamily: effectiveFontBlocksHoist ? undefined : effectiveFontFamily,
      blocksAutoHoist: effectiveFontBlocksHoist,
    };
  }

  // 多行或存在动态覆盖/相对样式/CSS 变量回退冲突的单行块：保留 <tspan> 并仅省略与父 <text> 有效继承值一致的属性
  const firstDy = firstLineDy(primitive);
  const blockFontUnresolved = isCssWideKeyword(primitive.fontFamily) || hasCssVar(primitive.fontFamily);
  const parentEffectiveFontFamily = blockFontUnresolved
    ? undefined
    : (primitive.fontFamily ?? (isStatic ? context.defaultFontFamily : undefined));
  const parentEffectiveFontWeight = isCssWideKeyword(primitive.fontWeight)
    ? undefined
    : (primitive.fontWeight ?? (isStatic ? 400 : undefined));
  const parentEffectiveFontStyle = isCssWideKeyword(primitive.fontStyle)
    ? undefined
    : (primitive.fontStyle ?? (isStatic ? 'normal' : undefined));

  let hasLineDependentOnAncestorFont = false;
  const children: Array<SvgNode> = primitive.lines.map((line, i) => {
    const lineFontUnresolved = isCssWideKeyword(line.fontFamily) || hasCssVar(line.fontFamily);
    if (lineFontUnresolved || (primitive.fontFamily === undefined && line.fontFamily === undefined)) {
      hasLineDependentOnAncestorFont = true;
    }
    const effectiveLineFill =
      !hasBlockFillAnimation && !isCssWideKeyword(line.fill) && line.fill === primitive.fill ? undefined : line.fill;
    const dy = i === 0 ? (firstDy === 0 ? undefined : firstDy) : primitive.lineHeight;
    const omitLineFontWeight =
      line.fontWeight !== undefined &&
      !RELATIVE_FONT_WEIGHTS.has(line.fontWeight) &&
      !isCssWideKeyword(line.fontWeight) &&
      !hasCssVar(line.fontWeight) &&
      parentEffectiveFontWeight !== undefined &&
      !RELATIVE_FONT_WEIGHTS.has(parentEffectiveFontWeight) &&
      !hasCssVar(parentEffectiveFontWeight) &&
      normalizeFontWeight(line.fontWeight) === normalizeFontWeight(parentEffectiveFontWeight);
    const omitLineFontStyle =
      line.fontStyle !== undefined &&
      !isCssWideKeyword(line.fontStyle) &&
      parentEffectiveFontStyle !== undefined &&
      line.fontStyle === parentEffectiveFontStyle;
    const omitLineFontFamily =
      line.fontFamily !== undefined && !lineFontUnresolved && line.fontFamily === parentEffectiveFontFamily;

    return withStyle(
      {
        tag: 'tspan',
        attrs: compactSvgAttrs({
          x: primitive.x,
          dy,
          fill: paintAttr(effectiveLineFill),
          // 浏览器对 <tspan> 不应用 opacity（非渲染组），用 fill-opacity 才能真正生效（Canvas 端经 globalAlpha 等效）
          'fill-opacity': isStatic && line.opacity === 1 ? undefined : line.opacity,
          'font-size': line.fontSize === primitive.fontSize ? undefined : line.fontSize,
          'font-family': omitLineFontFamily ? undefined : line.fontFamily,
          'font-weight': omitLineFontWeight ? undefined : line.fontWeight,
          'font-style': omitLineFontStyle ? undefined : line.fontStyle,
        }),
        children: [line.text],
      },
      fillOnlyStyle(effectiveLineFill),
    );
  });

  const node = withStyle(
    {
      tag: 'text',
      attrs: compactSvgAttrs({
        'data-retikz-id': elementId,
        x: primitive.x,
        y: primitive.y,
        'font-size': primitive.fontSize,
        'font-family':
          isStatic &&
          !blockFontUnresolved &&
          context.defaultFontFamily !== undefined &&
          primitive.fontFamily === context.defaultFontFamily
            ? undefined
            : primitive.fontFamily,
        'font-weight':
          isStatic && (primitive.fontWeight === 'normal' || primitive.fontWeight === 400)
            ? undefined
            : primitive.fontWeight,
        'font-style': isStatic && primitive.fontStyle === 'normal' ? undefined : primitive.fontStyle,
        'text-anchor': isStatic && primitive.align === 'start' ? undefined : primitive.align,
        'dominant-baseline': isStatic && dominantBaseline === 'alphabetic' ? undefined : dominantBaseline,
        fill: paintAttr(primitive.fill),
        opacity: rootOpacity,
      }),
      children,
    },
    fillOnlyStyle(primitive.fill),
  );

  const blocksAutoHoist = blockFontUnresolved || hasLineDependentOnAncestorFont;
  return {
    node,
    hoistableFontFamily: blockFontUnresolved ? undefined : primitive.fontFamily,
    blocksAutoHoist,
  };
};
