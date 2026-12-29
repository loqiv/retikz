import type { CanonicalTheme, IRBoxSpacing } from '@retikz/core';
import { resolveBoxSpacing, Side } from '@retikz/core';
import { LayoutAlignment, LayoutOverflow } from '@retikz/layout';
import type { IRSurface } from '@retikz/standard/presentation';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type { CanonicalLinkTheme, IRLinkDefaults, LinkThemeDefinition } from '../theme';
import { resolveLinkTheme } from '../theme';
import type { IRLinkFrame, IRLinkPresentation } from './schema';

/** Link 共享外框与展示区解析所需的输入片段 */
export type LinkFoundationSource = Readonly<{
  /** 图示标题、说明与显式图例内容 */
  presentation?: IRLinkPresentation;
  /** 覆盖主题的外框样式、图例停靠位置与区域间距 */
  frame?: IRLinkFrame;
  /** 当前图示实例声明的稀疏默认配置 */
  defaultLink?: IRLinkDefaults;
}>;

/** 解析 Link 共享外框与展示区所需的上下文 */
export type LinkFoundationResolveContext = Readonly<{
  /** 当前生效的完整 Core Theme */
  theme: CanonicalTheme;
  /** 按名称索引的 Link 主题定义注册表 */
  linkThemeDefinitions: ReadonlyMap<string, LinkThemeDefinition>;
}>;

/** 解析完成并补全默认值的完整 Link 外框配置 */
type CanonicalLinkFrame = Readonly<{
  /** 图例相对主绘图区的停靠方位 */
  legendPosition: Side;
  /** 图例沿停靠边切线方向的对齐方式 */
  legendAlign: NonNullable<IRLinkFrame['legendAlign']>;
  /** 标题与说明之间的间距，单位为用户单位 */
  titleDescriptionGap: number;
  /** 标题区与主绘图区之间的间距，单位为用户单位 */
  headingMainGap: number;
  /** 主绘图区与图例之间的间距，单位为用户单位 */
  drawingLegendGap: number;
  /** 外框边界与内部区域之间的内边距 */
  padding: number | IRBoxSpacing | undefined;
  /** 合并主题与显式覆盖后的外框背景 */
  background?: IRSurface['background'];
  /** 合并主题与显式覆盖后的外框边框 */
  border?: IRSurface['border'];
  /** 外框圆角半径 */
  cornerRadius: number;
  /** 内容超出外框时的溢出策略 */
  overflow: LayoutOverflow;
}>;

/** Link 共享外框与展示区下沉所需的完整解析结果 */
export type LinkFoundationResolution = Readonly<{
  /** 待装配的标题、说明与显式图例内容 */
  presentation?: IRLinkPresentation;
  /** 已补全默认值与主题覆盖的完整外框配置 */
  frame: CanonicalLinkFrame;
  /** 标题与说明区域最终生效的文字外观 */
  presentationAppearance: CanonicalLinkTheme['presentation'];
}>;

/** 解析 Diagram 外框与展示区配置并合并主题基线、实例默认配置与显式覆盖。未声明 `presentation.legend` 却指定图例停靠或间距字段时抛出 `RetikzLinkError` */
export const resolveLinkFoundation = (
  source: LinkFoundationSource,
  context: LinkFoundationResolveContext,
): LinkFoundationResolution => {
  const explicitFrame = source.frame;
  if (
    source.presentation?.legend === undefined &&
    (explicitFrame?.legendPosition !== undefined ||
      explicitFrame?.legendAlign !== undefined ||
      explicitFrame?.drawingLegendGap !== undefined)
  ) {
    const field =
      explicitFrame.legendPosition !== undefined
        ? 'legendPosition'
        : explicitFrame.legendAlign !== undefined
          ? 'legendAlign'
          : 'drawingLegendGap';
    throw new RetikzLinkError({
      code: RetikzLinkErrorCode.ResolveInvalid,
      message: 'Diagram Frame Legend placement requires an explicit Presentation Legend.',
      details: {
        capability: 'link-foundation',
        path: ['frame', field],
        reason: 'Legend position, alignment, and drawing gap are invalid without a Presentation Legend.',
      },
    });
  }

  const theme = resolveLinkTheme(context.theme, context.linkThemeDefinitions, source.defaultLink);
  const frame = {
    legendPosition: explicitFrame?.legendPosition ?? Side.Right,
    legendAlign: explicitFrame?.legendAlign ?? LayoutAlignment.Start,
    titleDescriptionGap: explicitFrame?.titleDescriptionGap ?? theme.frame.titleDescriptionGap,
    headingMainGap: explicitFrame?.headingMainGap ?? theme.frame.headingMainGap,
    drawingLegendGap: explicitFrame?.drawingLegendGap ?? theme.frame.drawingLegendGap,
    padding:
      explicitFrame?.padding === undefined
        ? theme.frame.padding
        : resolveBoxSpacing(explicitFrame.padding, 0, context.theme.tokens.spacing),
    cornerRadius: explicitFrame?.cornerRadius ?? theme.frame.cornerRadius,
    overflow: explicitFrame?.overflow ?? LayoutOverflow.Visible,
    ...(explicitFrame?.background === undefined
      ? theme.frame.background === undefined
        ? {}
        : { background: theme.frame.background }
      : { background: explicitFrame.background }),
    ...(explicitFrame?.border === undefined
      ? theme.frame.border === undefined
        ? {}
        : { border: theme.frame.border }
      : { border: explicitFrame.border }),
  };

  return {
    ...(source.presentation === undefined ? {} : { presentation: source.presentation }),
    frame,
    presentationAppearance: theme.presentation,
  };
};
