import type { IRChild, IRNode, IRScope, IRTextBlock } from '@retikz/core';
import { Side } from '@retikz/core';
import type { IRFlexLayoutItem } from '@retikz/layout';
import { createFlexLayout, FlexLayoutDirection, LayoutAlignment } from '@retikz/layout';
import type { IRSurface } from '@retikz/standard/presentation';
import { createSurface } from '@retikz/standard/presentation';

import type { CanonicalLinkTextAppearance } from '../theme';
import { mergeLinkPresentationTextAppearance } from '../theme';
import type { CanonicalLinkFoundation } from './resolve';

const flexItem = (key: string, child: IRChild, alignSelf?: LayoutAlignment): IRFlexLayoutItem => ({
  kind: 'flex',
  key,
  child,
  margin: 0,
  basis: 'content',
  grow: 0,
  shrink: 1,
  ...(alignSelf === undefined ? {} : { alignSelf }),
});

/** 创建仅绘制文本的无边框 Core Node，用于渲染图示标题或说明 */
const createLinkPresentationTextNode = (text: IRTextBlock, appearance: CanonicalLinkTextAppearance): IRNode => ({
  type: 'node',
  position: [0, 0],
  shape: 'rectangle',
  scale: 1,
  rotate: 0,
  text,
  style: {
    fill: 'none',
    stroke: 'none',
    strokeWidth: 0,
    textColor: appearance.textColor,
    font: appearance.font,
    opacity: appearance.opacity,
  },
  layout: {
    padding: 0,
    margin: 0,
    minimumSize: 0,
    textAlign: appearance.textAlign,
    lineHeight: appearance.lineHeight,
    ...(appearance.maxTextWidth === undefined ? {} : { maxTextWidth: appearance.maxTextWidth }),
  },
});

/** 组装标题与说明区域，并通过 `defaults.reset` 隔离外层 Node 默认样式 */
const headingContent = (foundation: CanonicalLinkFoundation): IRScope | undefined => {
  const title = foundation.presentation?.title;
  const description = foundation.presentation?.description;

  let child: IRChild;
  if (title === undefined) {
    if (description === undefined) return undefined;

    child = createLinkPresentationTextNode(
      description.text,
      mergeLinkPresentationTextAppearance(description, foundation.presentationAppearance.description),
    );
  } else if (description === undefined) {
    child = createLinkPresentationTextNode(
      title.text,
      mergeLinkPresentationTextAppearance(title, foundation.presentationAppearance.title),
    );
  } else {
    const titleNode = createLinkPresentationTextNode(
      title.text,
      mergeLinkPresentationTextAppearance(title, foundation.presentationAppearance.title),
    );
    const descriptionNode = createLinkPresentationTextNode(
      description.text,
      mergeLinkPresentationTextAppearance(description, foundation.presentationAppearance.description),
    );
    child = createFlexLayout({
      direction: FlexLayoutDirection.Column,
      gap: foundation.frame.titleDescriptionGap,
      alignItems: LayoutAlignment.Stretch,
      children: [flexItem('title', titleNode), flexItem('description', descriptionNode)],
    });
  }

  return {
    type: 'scope',
    children: [child],
    defaults: { reset: ['node'] },
  };
};

/** 按 `legendPosition` 与 `legendAlign` 组合主绘图区与可选图例 */
const mainContent = (foundation: CanonicalLinkFoundation, drawingChild: IRChild): IRChild => {
  const legend = foundation.presentation?.legend;
  if (legend === undefined) return drawingChild;

  const side = foundation.frame.legendPosition;
  const direction = side === Side.Top || side === Side.Bottom ? FlexLayoutDirection.Column : FlexLayoutDirection.Row;
  const legendItem = flexItem('legend', legend, foundation.frame.legendAlign);
  const drawingItem = flexItem('drawing', drawingChild, LayoutAlignment.Stretch);
  const legendFirst = side === Side.Top || side === Side.Left;

  return createFlexLayout({
    direction,
    gap: foundation.frame.drawingLegendGap,
    alignItems: LayoutAlignment.Stretch,
    children: legendFirst ? [legendItem, drawingItem] : [drawingItem, legendItem],
  });
};

/** 将已解析的 Diagram 外框、标题区、图例与主绘图区组合下沉为单个 Standard `Surface` */
export const lowerLinkFoundation = (foundation: CanonicalLinkFoundation, drawingChild: IRChild): IRSurface => {
  const heading = headingContent(foundation);
  const main = mainContent(foundation, drawingChild);
  const child =
    heading === undefined
      ? main
      : createFlexLayout({
          direction: FlexLayoutDirection.Column,
          gap: foundation.frame.headingMainGap,
          alignItems: LayoutAlignment.Stretch,
          children: [flexItem('heading', heading), flexItem('main', main)],
        });

  return createSurface({
    child,
    padding: foundation.frame.padding,
    overflow: foundation.frame.overflow,
    cornerRadius: foundation.frame.cornerRadius,
    ...(foundation.frame.background === undefined ? {} : { background: foundation.frame.background }),
    ...(foundation.frame.border === undefined ? {} : { border: foundation.frame.border }),
  });
};
