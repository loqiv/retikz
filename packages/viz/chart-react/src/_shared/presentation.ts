import type { IRLine, IRTextBlock } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import type { TextProps } from '@retikz/react';
import { Text } from '@retikz/react';
import type { FC, ReactNode } from 'react';
import { createElement, Fragment, isValidElement } from 'react';

import { ChartDisplayName } from '../display-name';
import { RetikzChartReactError } from '../error';

/** 图表展示文本标记组件（`ChartTitle`、`ChartSubtitle`、`ChartNote`、`ChartSource`）的公共属性 */
export type ChartPresentationMarkerProps = Readonly<{
  /** 展示文本正文，支持字符串、透明 `Fragment` 或 Core `<Text>` */
  children: ReactNode;
}>;

type ChartPresentationMarkerSlot = 'title' | 'subtitle' | 'note' | 'source';

type ChartPresentationMarkerComponent = FC<ChartPresentationMarkerProps> & {
  presentationSlot: ChartPresentationMarkerSlot;
};

const EMPTY_PRESENTATION: Partial<Record<ChartPresentationMarkerSlot, IRTextBlock>> = Object.freeze({});

const createPresentationMarker = (
  slot: ChartPresentationMarkerSlot,
  displayName: string,
): ChartPresentationMarkerComponent => {
  const Marker: FC<ChartPresentationMarkerProps> = () => null;
  const component = Marker as ChartPresentationMarkerComponent;
  component.presentationSlot = slot;
  component.displayName = displayName;

  return component;
};

/** 声明图表主标题的展示标记组件，渲染于副标题与绘图区之前 */
export const ChartTitle = createPresentationMarker('title', ChartDisplayName.ChartTitle);

/** 声明图表副标题的展示标记组件，渲染于主标题之后、绘图区之前 */
export const ChartSubtitle = createPresentationMarker('subtitle', ChartDisplayName.ChartSubtitle);

/** 声明图表补充说明的展示标记组件，渲染于绘图区之后、来源说明之前 */
export const ChartNote = createPresentationMarker('note', ChartDisplayName.ChartNote);

/** 声明图表数据来源的展示标记组件，渲染于最底部 */
export const ChartSource = createPresentationMarker('source', ChartDisplayName.ChartSource);

const isPresentationMarker = (value: unknown): value is ChartPresentationMarkerComponent =>
  value === ChartTitle || value === ChartSubtitle || value === ChartNote || value === ChartSource;

const collectTextLines = (children: ReactNode): Array<IRLine> => {
  const lines: Array<IRLine> = [];

  const append = (value: ReactNode): void => {
    if (value === null || value === undefined || typeof value === 'boolean') return;
    if (Array.isArray(value)) {
      value.forEach(append);
      return;
    }

    if (typeof value === 'string') {
      lines.push(value);
      return;
    }

    if (isValidElement(value) && value.type === Fragment) {
      append(value.props.children as ReactNode);
      return;
    }

    if (isValidElement<TextProps>(value) && value.type === Text) {
      const props = value.props;
      const text = String(props.children);
      const line: IRLine =
        props.fill === undefined && props.opacity === undefined && props.font === undefined
          ? text
          : { text, ...pickDefined(props, ['fill', 'opacity', 'font']) };
      lines.push(line);

      return;
    }

    throw new RetikzChartReactError('chart react: presentation marker children accept only strings, Fragment, or Text');
  };

  append(children);
  return lines;
};

const buildTextBlock = (children: ReactNode): IRTextBlock => {
  if (typeof children === 'string') return children;
  const lines = collectTextLines(children);
  const first = lines.at(0);
  if (first === undefined)
    throw new RetikzChartReactError('chart react: presentation marker requires at least one text line');

  return lines.length === 1 && typeof first === 'string' ? first : lines;
};

/** React children 中提取出的固定 presentation slots 与剩余 children */
type ChartPresentationMarkerSplit = Readonly<{
  /** 已从子元素中提取的固定展示槽位 */
  presentation: Partial<Record<ChartPresentationMarkerSlot, IRTextBlock>>;
  /** 移除展示 marker 后继续收集的图表子声明 */
  chartChildren: ReactNode;
}>;

/**
 * 从子节点与透明 `Fragment` 中提取展示文本标记，并返回其余图表子声明
 * @description 标记在 JSX 中的书写顺序固定映射到 `title`、`subtitle`、`note`、`source` 四个槽位
 * @param children 图表组件的原始 JSX 子节点
 * @returns 提取出的展示文本槽位映射与剩余图表子节点
 * @throws {RetikzChartReactError} 当同一槽位重复出现，或标记正文为空、包含非文本节点时抛出
 */
export const splitPresentationMarkers = (children: ReactNode): ChartPresentationMarkerSplit => {
  if (children === null || children === undefined || typeof children === 'boolean') {
    return { presentation: EMPTY_PRESENTATION, chartChildren: children };
  }

  let presentation: Partial<Record<ChartPresentationMarkerSlot, IRTextBlock>> | undefined;

  const visit = (value: ReactNode): ReactNode => {
    if (value === null || value === undefined || typeof value === 'boolean') return value;
    if (Array.isArray(value)) {
      let cloned: Array<ReactNode> | undefined;
      for (let index = 0; index < value.length; index++) {
        const item = value[index];
        const next = visit(item);
        if (cloned !== undefined) {
          cloned.push(next);
        } else if (next !== item) {
          cloned = value.slice(0, index);
          cloned.push(next);
        }
      }
      return cloned ?? value;
    }
    if (!isValidElement(value)) return value;
    if (value.type === Fragment) {
      const inner = value.props.children as ReactNode;
      const nextInner = visit(inner);
      return nextInner === inner ? value : createElement(Fragment, null, nextInner);
    }
    if (!isPresentationMarker(value.type)) return value;

    const slot = value.type.presentationSlot;
    presentation ??= {};
    if (presentation[slot] !== undefined) {
      throw new RetikzChartReactError(`chart react: presentation marker '${slot}' may appear at most once`);
    }

    presentation[slot] = buildTextBlock((value.props as ChartPresentationMarkerProps).children);

    return null;
  };

  const chartChildren = visit(children);
  return { presentation: presentation ?? EMPTY_PRESENTATION, chartChildren };
};
