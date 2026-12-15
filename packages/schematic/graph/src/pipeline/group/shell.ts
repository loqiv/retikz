import type { CompositeCompileContext } from '@retikz/core';
import { resolveBoxSpacing } from '@retikz/core';
import { intrinsicLayoutProposal } from '@retikz/layout';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import type { GraphDefinitionOptions } from '../../contract';
import type { GraphDefinitionRegistries } from '../../providers';
import { resolveGraphDefinitionOptions } from '../../providers';
import { resolveGraphTheme } from '../../resolve';
import type { IRGroup } from '../../schemas';
import { lowerGroupCaptionComposition, groupPaddingOf } from './lower';

/** 分组外框的最小尺寸与正文区域内缩度量，供自动布局计算分组边界 */
export type GroupShellMetrics = Readonly<{
  /** 分组外框所需的最小宽高（包含内边距与标题区） */
  minimumSize: Readonly<Pick<BoundsRect, 'width' | 'height'>>;
  /** 正文内容区到分组外框四边的内缩量 */
  contentInsets: Readonly<BoundsInsets>;
}>;

/** 基于分组 IR 与当前编译上下文计算外框最小尺寸及正文内缩，不投影正文子树 */
const groupShellMetrics = (source: IRGroup, context: CompositeCompileContext): GroupShellMetrics => {
  const padding = resolveBoxSpacing(groupPaddingOf({ source }), 0);
  const caption = lowerGroupCaptionComposition(source);
  let captionWidth = 0;
  let captionHeight = 0;
  if (caption !== undefined) {
    const probe = context.measureChild(caption.child, intrinsicLayoutProposal('natural'), 'both');
    if (probe.kind === 'failed') return context.raise(probe.failure);
    captionWidth = probe.result.axis === 'y' ? 0 : probe.result.width;
    captionHeight = probe.result.axis === 'x' ? 0 : probe.result.height;
  }
  const captionHeightWithGap = caption === undefined ? 0 : captionHeight + caption.bodyGap;
  const contentInsets = {
    top: padding.top + (caption?.side === 'top' ? captionHeightWithGap : 0),
    right: padding.right,
    bottom: padding.bottom + (caption?.side === 'bottom' ? captionHeightWithGap : 0),
    left: padding.left,
  };

  return {
    minimumSize: {
      width: captionWidth + padding.left + padding.right,
      height: captionHeightWithGap + padding.top + padding.bottom,
    },
    contentInsets,
  };
};

/**
 * 基于已解析的 Graph 注册表测量分组外框的最小尺寸与正文内缩
 * @param source 待测量的分组 IR
 * @param context 当前复合组件编译上下文
 * @param options 已校验的 Graph 扩展注册表集合
 * @returns 分组外框度量结果
 */
export const measureResolvedGroupShell = (
  source: IRGroup,
  context: CompositeCompileContext,
  options: GraphDefinitionRegistries,
): GroupShellMetrics => {
  resolveGraphTheme(context.theme, options.graphThemeDefinitions);
  return groupShellMetrics(source, context.withScope(source));
};

/**
 * 测量分组外框的最小尺寸与正文内缩，自动依据分组的标题区、内边距与外框配置计算
 * @param source 待测量的分组 IR
 * @param context 当前复合组件编译上下文
 * @param options 可选的 Graph 扩展定义配置，默认仅使用内置注册表
 * @returns 分组外框度量结果
 */
export const measureGroupShell = (
  source: IRGroup,
  context: CompositeCompileContext,
  options: GraphDefinitionOptions = {},
): GroupShellMetrics => measureResolvedGroupShell(source, context, resolveGraphDefinitionOptions(options));

export { createGroupBodyAllocation } from './allocation';
