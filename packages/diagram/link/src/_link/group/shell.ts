import type {
  CanonicalTheme,
  CompositeCompileContext,
  CompositeCoreProviderKey,
  CompositeDefinition,
  CompositeEvaluationResult,
  CoreDependencyProvider,
  IRChild,
  IRNode,
  IRNodeLabelSidePosition,
  IRScope,
} from '@retikz/core';
import { defineComposite, resolveBoxSpacing, ThemeMode } from '@retikz/core';
import type { IRFlexLayoutItem } from '@retikz/layout';
import {
  createFlexLayout,
  FlexLayoutDirection,
  flexLayoutProvider,
  intrinsicLayoutProposal,
  LayoutAlignment,
  LayoutOverflow,
  requireLayoutProbe,
} from '@retikz/layout';
import type { BoundsInsets, BoundsRect } from '@retikz/math';
import type { IRSurface } from '@retikz/standard/presentation';
import { createSurface, surfaceProvider } from '@retikz/standard/presentation';

import { LINK_NAMESPACE } from '../constants';
import { groupBodyAllocationProviderKey } from './allocation';
import type { IRGroupCaptionText, IRLinkGroupShell } from './schema';
import { LINK_GROUP_SHELL_TYPE, LinkGroupShellSchema } from './schema';

const DEFAULT_GROUP_PADDING = 10;

const DEFAULT_GROUP_LABEL_POSITION: IRNodeLabelSidePosition = { side: 'bottom', fraction: 0 };

const DEFAULT_GROUP_LABEL_FONT = { size: 'xs' as const };

const DEFAULT_GROUP_LABEL_TEXT_COLOR = 'gray' as const;

const DEFAULT_CAPTION_GAP = 4;

/** 分组标题区下沉后的子元素、相对位置与正文间距 */
export type GroupCaptionComposition = Readonly<{
  child: IRChild;
  side: 'top' | 'bottom';
  bodyGap: number;
}>;

/** 分组外框的最小尺寸与正文区域内缩度量，供自动布局计算分组边界 */
export type GroupShellMetrics = Readonly<{
  minimumSize: Readonly<Pick<BoundsRect, 'width' | 'height'>>;
  contentInsets: Readonly<BoundsInsets>;
}>;

const defaultGroupShellAppearance = (theme: CanonicalTheme) => ({
  background: {
    fill: theme.mode === ThemeMode.Dark ? '#1e293b' : '#f8fafc',
    opacity: { fill: theme.mode === ThemeMode.Dark ? 0.35 : 0.6 },
  },
  border: {
    stroke: theme.colors.semantic.guide,
    strokeWidth: 1,
  },
  cornerRadius: 8,
});

const groupScopeProps = (source: IRLinkGroupShell): Omit<IRScope, 'type' | 'children'> => {
  const {
    namespace: _namespace,
    type: _type,
    caption: _caption,
    labels: _labels,
    padding: _padding,
    background: _background,
    border: _border,
    cornerRadius: _cornerRadius,
    overflow: _overflow,
    children: _children,
    ...scope
  } = source;
  void _namespace;
  void _type;
  void _caption;
  void _labels;
  void _padding;
  void _background;
  void _border;
  void _cornerRadius;
  void _overflow;
  void _children;

  return scope;
};

const captionNode = (text: IRGroupCaptionText, kind: 'title' | 'description'): IRNode => {
  const defaultFont = kind === 'title' ? { size: 'sm' as const } : { size: 'xs' as const };
  return {
    type: 'node',
    position: [0, 0],
    shape: 'rectangle',
    scale: 1,
    rotate: 0,
    text: text.text,
    style: {
      fill: 'none',
      stroke: 'none',
      textColor: 'currentColor',
      opacity: kind === 'description' ? 0.7 : 1,
      ...(text.textColor === undefined ? {} : { textColor: text.textColor }),
      ...(text.opacity === undefined ? {} : { opacity: text.opacity }),
      font: { ...defaultFont, ...text.font },
    },
    layout: {
      padding: 0,
      margin: 0,
      minimumSize: 0,
      ...(text.align === undefined ? {} : { textAlign: text.align }),
      ...(text.lineHeight === undefined ? {} : { lineHeight: text.lineHeight }),
      ...(text.maxTextWidth === undefined ? {} : { maxTextWidth: text.maxTextWidth }),
    },
  };
};

const flexItem = (key: string, child: IRChild): IRFlexLayoutItem => ({
  kind: 'flex',
  key,
  child,
  margin: 0,
  basis: 'content',
  grow: 0,
  shrink: 1,
});

const captionContent = (source: IRLinkGroupShell): IRChild | undefined => {
  const caption = source.caption;
  if (caption === undefined) return undefined;

  const items: Array<IRFlexLayoutItem> = [];
  if (caption.title !== undefined) items.push(flexItem('title', captionNode(caption.title, 'title')));
  if (caption.description !== undefined) {
    items.push(flexItem('description', captionNode(caption.description, 'description')));
  }

  const layout = createFlexLayout({
    direction: caption.direction === 'vertical' ? FlexLayoutDirection.Column : FlexLayoutDirection.Row,
    gap: caption.itemGap ?? DEFAULT_CAPTION_GAP,
    alignItems: LayoutAlignment.Start,
    children: items,
  });

  return {
    type: 'scope',
    children: [layout],
    defaults: { reset: ['node'] },
  };
};

export const lowerGroupCaptionComposition = (source: IRLinkGroupShell): GroupCaptionComposition | undefined => {
  const child = captionContent(source);
  if (child === undefined) return undefined;

  return {
    child,
    side: source.caption?.side === 'bottom' ? 'bottom' : 'top',
    bodyGap: source.caption?.bodyGap ?? DEFAULT_CAPTION_GAP,
  };
};

const groupContent = (source: IRLinkGroupShell): IRChild => {
  const caption = lowerGroupCaptionComposition(source);
  const children = source.children ?? [];
  const body: IRChild | undefined = children.length === 0 ? undefined : { type: 'scope', children: [...children] };
  if (caption === undefined && body === undefined) return { type: 'scope', children: [] };
  if (caption === undefined) return body!;
  if (body === undefined) return caption.child;

  const top = caption.side === 'top';
  return createFlexLayout({
    direction: FlexLayoutDirection.Column,
    gap: caption.bodyGap,
    alignItems: LayoutAlignment.Stretch,
    children: top
      ? [flexItem('caption', caption.child), flexItem('body', body)]
      : [flexItem('body', body), flexItem('caption', caption.child)],
  });
};

const lowerGroupSurface = (source: IRLinkGroupShell, theme: CanonicalTheme): IRSurface => {
  const defaults = defaultGroupShellAppearance(theme);
  return createSurface({
    namespace: 'standard',
    type: 'surface',
    child: groupContent(source),
    padding: source.padding ?? DEFAULT_GROUP_PADDING,
    overflow: source.overflow ?? LayoutOverflow.Visible,
    background: source.background ?? defaults.background,
    border: source.border ?? defaults.border,
    cornerRadius: source.cornerRadius ?? defaults.cornerRadius,
  });
};

const lowerGroupLabelHost = (source: IRLinkGroupShell, width: number, height: number): IRNode => ({
  type: 'node',
  position: [width / 2, height / 2],
  shape: 'rectangle',
  scale: 1,
  rotate: 0,
  ...(source.labels === undefined
    ? {}
    : {
        label: source.labels.map(label => ({
          ...label,
          font: { ...label.font, size: label.font?.size ?? DEFAULT_GROUP_LABEL_FONT.size },
          textColor: label.textColor ?? DEFAULT_GROUP_LABEL_TEXT_COLOR,
          align: label.align ?? 'start',
          position: label.position ?? DEFAULT_GROUP_LABEL_POSITION,
        })),
      }),
  style: { fill: 'none', stroke: 'none', textColor: 'currentColor', opacity: 1 },
  layout: { padding: 0, margin: 0, minimumSize: { width, height } },
});

/** 测量分组外框的最小尺寸与正文区域内缩 */
export const measureGroupShell = (source: IRLinkGroupShell, context: CompositeCompileContext): GroupShellMetrics => {
  const scopedContext = context.withScope(source);
  const padding = resolveBoxSpacing(source.padding ?? DEFAULT_GROUP_PADDING, 0);
  const caption = lowerGroupCaptionComposition(source);
  let captionWidth = 0;
  let captionHeight = 0;
  if (caption !== undefined) {
    const probe = scopedContext.measureChild(caption.child, intrinsicLayoutProposal('natural'), 'both');
    if (probe.kind === 'failed') return scopedContext.raise(probe.failure);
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

const compileGroupShell = (source: IRLinkGroupShell, context: CompositeCompileContext): CompositeEvaluationResult => {
  const scopedContext = context.withScope(source);
  const shellSurface = lowerGroupSurface(source, scopedContext.theme);
  const bodyPath =
    source.caption === undefined ? ['child'] : ['child', 'children', source.caption.side === 'bottom' ? 0 : 1, 'child'];
  const children = source.children ?? [];
  const child = scopedContext.transferChild(
    shellSurface,
    children.map((_, index) => ({
      from: ['children', index],
      to: [...bodyPath, 'children', index],
    })),
  );
  if (scopedContext.evaluation.kind === 'contribution') {
    const probe = scopedContext.measureChild(child, scopedContext.proposal, scopedContext.evaluation.axis);
    if (probe.kind === 'failed') return scopedContext.raise(probe.failure);
    return { kind: 'contribution', contribution: probe.result };
  }
  const surface = requireLayoutProbe(scopedContext, child, scopedContext.proposal);
  const { width, height } = surface.slotSize;
  const host = lowerGroupLabelHost(source, width, height);

  return {
    allocationBounds: { x: 0, y: 0, width, height },
    children: [
      scopedContext.createScope(groupScopeProps(source), [
        scopedContext.replay(surface),
        scopedContext.createScope({ defaults: { reset: ['node'] } }, [host]),
      ]),
    ],
  };
};

export const linkGroupShellDefinition: CompositeDefinition<
  IRLinkGroupShell,
  typeof LINK_NAMESPACE,
  typeof LINK_GROUP_SHELL_TYPE
> = defineComposite({
  namespace: LINK_NAMESPACE,
  type: LINK_GROUP_SHELL_TYPE,
  schema: LinkGroupShellSchema,
  compile: compileGroupShell,
});

export const linkGroupShellProviderKey: CompositeCoreProviderKey = Object.freeze({
  capability: 'composite',
  namespace: LINK_NAMESPACE,
  type: LINK_GROUP_SHELL_TYPE,
});

export const linkGroupShellProvider: CoreDependencyProvider = Object.freeze({
  key: linkGroupShellProviderKey,
  dependencies: Object.freeze([surfaceProvider.key, flexLayoutProvider.key, groupBodyAllocationProviderKey]),
  makeDefinition: () => linkGroupShellDefinition,
});
