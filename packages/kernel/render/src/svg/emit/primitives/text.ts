import type { TextPrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import { calculateFirstLineDy } from '../../../_shared';
import { hasCssVar, SvgOutputMode } from '../_shared';
import type { SvgAttrs, SvgNode, SvgStyle } from '../_shared';
import type { SvgEmitContext, SvgEmitEnv } from './shared';
import { collectActiveAnimationState, isContextDependentFont, isCssWideKeyword } from './shared';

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
type BuiltTextNode = Readonly<{
  /** 生成的 `<text>` 描述节点 */
  node: SvgNode;
  /** 可参与文档级自动提升的有效字体族（缺省或依赖祖先时为 `undefined`） */
  hoistableFontFamily: string | undefined;
  /** 是否存在未指定或依赖祖先级联上下文的字体声明，导致全图必须放弃自动字体提升 */
  blocksAutoHoist: boolean;
}>;

const normalizeFontWeight = (weight: string | number): string | number => (weight === 'normal' ? 400 : weight);

/** 构建 `<text>` 节点：无覆盖/相对样式/CSS 变量回退冲突的单行文本拍平为直属文本节点，多行 `<tspan>` 按父级有效继承值省略冗余属性 */
export const buildTextNode = (primitive: TextPrimitive, env: SvgEmitEnv, context: SvgEmitContext): BuiltTextNode => {
  const isStatic = env.mode === SvgOutputMode.Static;
  const elementId = isStatic || context.isResourceContent ? undefined : primitive.id;
  const activeAnimationState = collectActiveAnimationState(primitive.animations, env);
  const hasBlockFillAnimation = activeAnimationState.hasFill;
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

  let rootFontSize: number;
  let rootFontFamily: string | undefined;
  let rootFontWeight: TextPrimitive['fontWeight'];
  let rootFontStyle: TextPrimitive['fontStyle'];
  let rootFill: string | undefined;
  let rootFillOpacity: number | undefined;
  let children: Array<SvgNode | string>;
  let hoistableFontFamily: string | undefined;
  let blocksAutoHoist: boolean;

  if (canFlattenSingleLine) {
    rootFontSize = singleLine.fontSize ?? primitive.fontSize;
    rootFontFamily = singleLine.fontFamily ?? primitive.fontFamily;
    rootFontWeight = singleLine.fontWeight ?? primitive.fontWeight;
    rootFontStyle = singleLine.fontStyle ?? primitive.fontStyle;
    rootFill = singleLine.fill ?? primitive.fill;
    rootFillOpacity = singleLine.opacity;
    children = [singleLine.text];
    blocksAutoHoist = isContextDependentFont(rootFontFamily);
    hoistableFontFamily = blocksAutoHoist ? undefined : rootFontFamily;
  } else {
    // 多行或存在动态覆盖/相对样式/CSS 变量回退冲突的单行块：保留 <tspan> 并仅省略与父 <text> 有效继承值一致的属性
    const firstDy = calculateFirstLineDy(primitive);
    const blockFontUnresolved = isCssWideKeyword(primitive.fontFamily) || hasCssVar(primitive.fontFamily);
    const parentEffectiveFontFamily = blockFontUnresolved ? undefined : primitive.fontFamily;
    const parentEffectiveFontWeight = isCssWideKeyword(primitive.fontWeight)
      ? undefined
      : (primitive.fontWeight ?? (isStatic ? 400 : undefined));
    const parentEffectiveFontStyle = isCssWideKeyword(primitive.fontStyle)
      ? undefined
      : (primitive.fontStyle ?? (isStatic ? 'normal' : undefined));

    let hasLineDependentOnAncestorFont = false;
    const lines = primitive.lines;
    const tspanChildren: Array<SvgNode> = new Array<SvgNode>(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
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

      const lineAttrs: SvgAttrs = { x: primitive.x };
      if (dy !== undefined) lineAttrs.dy = dy;
      let lineStyle: SvgStyle | undefined;
      if (effectiveLineFill !== undefined) {
        if (hasCssVar(effectiveLineFill)) lineStyle = { fill: effectiveLineFill };
        else lineAttrs.fill = effectiveLineFill;
      }
      // 浏览器对 <tspan> 不应用 opacity（非渲染组），用 fill-opacity 才能真正生效（Canvas 端经 globalAlpha 等效）
      if (line.opacity !== undefined && !(isStatic && line.opacity === 1)) lineAttrs['fill-opacity'] = line.opacity;
      if (line.fontSize !== undefined && line.fontSize !== primitive.fontSize) lineAttrs['font-size'] = line.fontSize;
      if (!omitLineFontFamily && line.fontFamily !== undefined) lineAttrs['font-family'] = line.fontFamily;
      if (!omitLineFontWeight && line.fontWeight !== undefined) lineAttrs['font-weight'] = line.fontWeight;
      if (!omitLineFontStyle && line.fontStyle !== undefined) lineAttrs['font-style'] = line.fontStyle;

      tspanChildren[i] =
        lineStyle !== undefined
          ? { tag: 'tspan', attrs: lineAttrs, style: lineStyle, children: [line.text] }
          : { tag: 'tspan', attrs: lineAttrs, children: [line.text] };
    }

    rootFontSize = primitive.fontSize;
    rootFontFamily = primitive.fontFamily;
    rootFontWeight = primitive.fontWeight;
    rootFontStyle = primitive.fontStyle;
    rootFill = primitive.fill;
    children = tspanChildren;
    blocksAutoHoist = blockFontUnresolved || hasLineDependentOnAncestorFont;
    hoistableFontFamily = blockFontUnresolved ? undefined : primitive.fontFamily;
  }

  // ⚡条件直写文本 attrs 替代 compactSvgAttrs + withStyle，消除多层对象与闭包分配
  const attrs: SvgAttrs = {};
  if (elementId !== undefined) attrs['data-retikz-id'] = elementId;
  attrs.x = primitive.x;
  attrs.y = primitive.y;
  attrs['font-size'] = rootFontSize;
  if (rootFontFamily !== undefined) attrs['font-family'] = rootFontFamily;
  if (rootFontWeight !== undefined && !(isStatic && (rootFontWeight === 'normal' || rootFontWeight === 400))) {
    attrs['font-weight'] = rootFontWeight;
  }
  if (rootFontStyle !== undefined && !(isStatic && rootFontStyle === 'normal')) {
    attrs['font-style'] = rootFontStyle;
  }
  if (!(isStatic && primitive.align === 'start')) attrs['text-anchor'] = primitive.align;
  if (!(isStatic && dominantBaseline === 'alphabetic')) attrs['dominant-baseline'] = dominantBaseline;
  let rootStyle: SvgStyle | undefined;
  if (rootFill !== undefined) {
    if (hasCssVar(rootFill)) rootStyle = { fill: rootFill };
    else attrs.fill = rootFill;
  }
  if (rootFillOpacity !== undefined && !(isStatic && rootFillOpacity === 1)) {
    attrs['fill-opacity'] = rootFillOpacity;
  }
  if (rootOpacity !== undefined) attrs.opacity = rootOpacity;

  const node: SvgNode =
    rootStyle !== undefined ? { tag: 'text', attrs, style: rootStyle, children } : { tag: 'text', attrs, children };

  return { node, hoistableFontFamily, blocksAutoHoist };
};
