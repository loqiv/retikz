import type {
  CanonicalTheme,
  CompositeLayoutContext,
  CompositeCoreProviderKey,
  CompositeDefinition,
  CssColorValue,
  LayoutChildHandle,
  CoreDependencyProvider,
  IRChild,
  IRNode,
  IRNodeLabel,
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
} from '@retikz/layout';
import type { BoundsInsets, BoundsRect } from '@retikz/math';
import type { IRSurface } from '@retikz/standard/presentation';
import { createSurface, surfaceProvider } from '@retikz/standard/presentation';

import { LINK_NAMESPACE } from '../constants';
import { groupBodyAllocationProviderKey } from './allocation';
import type { IRGroupCaption, IRGroupCaptionText, IRLinkGroupShell } from './schema';
import { LINK_GROUP_SHELL_TYPE, LinkGroupShellSchema } from './schema';

const DEFAULT_GROUP_PADDING = 10;

const DEFAULT_GROUP_LABEL_POSITION: IRNodeLabelSidePosition = { side: 'bottom', fraction: 0 };

const DEFAULT_GROUP_LABEL_FONT = { size: 'xs' as const };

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
    fill: theme.tokens.color.foreground.muted,
    opacity: { fill: theme.mode === ThemeMode.Dark ? 0.14 : 0.08 },
  },
  border: {
    stroke: theme.tokens.color.foreground.muted,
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

const captionContent = (caption: IRGroupCaption | undefined): IRChild | undefined => {
  if (caption === undefined) return undefined;

  const items: Array<IRFlexLayoutItem> = [];
  if ('title' in caption) items.push(flexItem('title', captionNode(caption.title, 'title')));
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

/** 将分组外框标题区下沉为弹性布局子节点及位置与间距配置 */
export const lowerGroupCaptionComposition = (
  caption: IRGroupCaption | undefined,
): GroupCaptionComposition | undefined => {
  const child = captionContent(caption);
  if (child === undefined) return undefined;

  return {
    child,
    side: caption?.side === 'bottom' ? 'bottom' : 'top',
    bodyGap: caption?.bodyGap ?? DEFAULT_CAPTION_GAP,
  };
};

const groupContent = (source: IRLinkGroupShell): IRChild => {
  const caption = lowerGroupCaptionComposition(source.caption);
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
    child: groupContent(source),
    padding: source.padding ?? DEFAULT_GROUP_PADDING,
    overflow: source.overflow ?? LayoutOverflow.Visible,
    background: source.background ?? defaults.background,
    border: source.border ?? defaults.border,
    cornerRadius: source.cornerRadius ?? defaults.cornerRadius,
  });
};

const lowerGroupLabelHost = (
  labels: ReadonlyArray<IRNodeLabel> | undefined,
  width: number,
  height: number,
  defaultTextColor: CssColorValue,
): IRNode => ({
  type: 'node',
  position: [width / 2, height / 2],
  shape: 'rectangle',
  scale: 1,
  rotate: 0,
  ...(labels === undefined
    ? {}
    : {
        label: labels.map(label => ({
          ...label,
          font: { ...label.font, size: label.font?.size ?? DEFAULT_GROUP_LABEL_FONT.size },
          textColor: label.textColor ?? defaultTextColor,
          align: label.align ?? 'start',
          position: label.position ?? DEFAULT_GROUP_LABEL_POSITION,
        })),
      }),
  style: { fill: 'none', stroke: 'none', textColor: 'currentColor', opacity: 1 },
  layout: { padding: 0, margin: 0, minimumSize: { width, height } },
});

/** 测量分组外框的最小尺寸与正文区域内缩 */
export const measureGroupShell = (source: IRLinkGroupShell, context: CompositeLayoutContext): GroupShellMetrics => {
  const scopedContext = context.withScope(source);
  const padding = resolveBoxSpacing(source.padding ?? DEFAULT_GROUP_PADDING, 0, scopedContext.theme.tokens.spacing);
  const caption = lowerGroupCaptionComposition(source.caption);
  let captionWidth = 0;
  let captionHeight = 0;
  if (caption !== undefined) {
    const probe = scopedContext.tryMeasureChild(
      scopedContext.getOrCreateChild('caption:' + JSON.stringify(caption.child), () => caption.child),
      intrinsicLayoutProposal('natural'),
      'both',
    );
    if (probe.kind === 'failed') return scopedContext.raise(probe.failure);
    captionWidth = probe.result.width;
    captionHeight = probe.result.height;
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

type LinkGroupShellComposite = CompositeDefinition<
  IRLinkGroupShell,
  IRLinkGroupShell,
  LayoutChildHandle,
  typeof LINK_NAMESPACE,
  typeof LINK_GROUP_SHELL_TYPE
>;

const layoutGroupShell: LinkGroupShellComposite['layout'] = (source, request, context) => {
  const scopedContext = context.withScope(source);
  const shellSurface = lowerGroupSurface(source, scopedContext.theme);
  const bodyPath =
    source.caption === undefined ? ['child'] : ['child', 'children', source.caption.side === 'bottom' ? 0 : 1, 'child'];
  const children = source.children ?? [];
  const child = scopedContext.getOrCreateChild('surface', () =>
    scopedContext.transferChild(
      shellSurface,
      children.map((_, index) => ({
        from: ['children', index],
        to: [...bodyPath, 'children', index],
      })),
    ),
  );
  if (request.kind === 'contribution') {
    const probe = scopedContext.tryMeasureChild(child, request.proposal, request.axis);
    if (probe.kind === 'failed') return scopedContext.raise(probe.failure);
    return { kind: 'contribution', contribution: probe.result };
  }
  const selected = scopedContext.tryLayoutChild(child, request.proposal);
  if (selected.kind === 'failed') return scopedContext.raise(selected.failure);
  const surface = selected.result;
  const { width, height } = scopedContext.getSlotSize(surface);
  return {
    kind: 'layout',
    layout: {
      allocationBounds: { x: 0, y: 0, width, height },
      placements: [{ layout: surface }],
      outputInput: surface,
    },
  };
};

/** 分组外框的复合组件定义 */
export const linkGroupShellDefinition: LinkGroupShellComposite = defineComposite({
  namespace: LINK_NAMESPACE,
  type: LINK_GROUP_SHELL_TYPE,
  schema: LinkGroupShellSchema,
  prepare: source => source,
  layout: layoutGroupShell,
  compose: (source, { allocationBounds: { width, height }, outputInput }, context) => {
    const ctx = context.withScope(source);
    return {
      children: [
        ctx.createScope(groupScopeProps(source), [
          ctx.placeChild(outputInput),
          ctx.createScope({ defaults: { reset: ['node'] } }, [
            lowerGroupLabelHost(source.labels, width, height, ctx.theme.tokens.color.foreground.muted),
          ]),
        ]),
      ],
    };
  },
});

/** 分组外框的 Core 复合组件提供者键 */
export const linkGroupShellProviderKey: CompositeCoreProviderKey = Object.freeze({
  capability: 'composite',
  namespace: LINK_NAMESPACE,
  type: LINK_GROUP_SHELL_TYPE,
});

/** 分组外框的 Core 依赖提供者，声明对面板、弹性布局与正文分配的依赖 */
export const linkGroupShellProvider: CoreDependencyProvider = Object.freeze({
  key: linkGroupShellProviderKey,
  dependencies: Object.freeze([surfaceProvider.key, flexLayoutProvider.key, groupBodyAllocationProviderKey]),
  makeDefinition: () => linkGroupShellDefinition,
});
