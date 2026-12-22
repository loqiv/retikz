import type { ReactInputEmbedContext } from '@retikz/react';
import { convertReactToInputScene } from '@retikz/react';
import { RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard';
import type { InputChild } from '@retikz/vanilla';
import type { ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import { visitReactChildren } from '../../react-children';
import type { LegendItemProps, LegendRampProps, LegendTickProps, LegendTitleProps } from './LegendMarkers';
import { LegendItem, LegendRamp, LegendTick, LegendTitle } from './LegendMarkers';

type LegendItemsChildren = Readonly<{
  title?: string | InputChild;
  items: Array<Readonly<{ key?: string; sample: InputChild; label?: string | InputChild }>>;
}>;

type LegendRampChildren = Readonly<{
  title?: string | InputChild;
  sample: InputChild;
  ticks: Array<Readonly<{ key?: string; offset: number; label?: string | InputChild }>>;
}>;

/** 递归展开数组与 React `Fragment`，忽略 `null`、`undefined` 与布尔占位节点 */
const flattenLegendNodes = (children: ReactNode): Array<ReactNode> => {
  const flattened: Array<ReactNode> = [];
  visitReactChildren(children, child => flattened.push(child));
  return flattened;
};

/** 判断节点是否为可由 `@retikz/react` 收集的函数组件 React 元素 */
const isConvertibleElement = (node: ReactNode): node is ReactElement =>
  isValidElement(node) && typeof node.type === 'function';

/** 收集必填插槽中的单个 React 绘图元素并转换为标准图例子节点；插槽为空、含多元素或转换结果非单个绘图子节点时抛出 `AuthoringInvalid` 错误 */
const collectRequiredSlot = (children: ReactNode, label: string, embedIdPrefix: string): InputChild => {
  const nodes = flattenLegendNodes(children);
  if (nodes.length !== 1 || !isConvertibleElement(nodes[0])) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: `${label} must contain exactly one convertible React element.`,
      details: { count: nodes.length, label },
    });
  }

  const input = convertReactToInputScene(nodes[0], { embedIdPrefix });
  const childrenInput = input.children;
  if (childrenInput.length !== 1) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: `${label} must contain exactly one authoring child.`,
      details: { count: childrenInput.length, label },
    });
  }

  return childrenInput[0];
};

/** 收集必填文本或绘图插槽；全为纯字符串时拼接为字符串，否则要求恰好包含一个可转换 React 绘图元素 */
const collectRequiredTextOrSlot = (children: ReactNode, label: string, embedIdPrefix: string): string | InputChild => {
  const nodes = flattenLegendNodes(children);
  if (nodes.length > 0 && nodes.every(node => typeof node === 'string')) return nodes.join('');
  if (nodes.length !== 1 || !isConvertibleElement(nodes[0])) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: `${label} must contain plain text or exactly one convertible React element.`,
      details: { count: nodes.length, label },
    });
  }

  const input = convertReactToInputScene(nodes[0], { embedIdPrefix });
  const childrenInput = input.children;
  if (childrenInput.length !== 1) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: `${label} must contain exactly one authoring child.`,
      details: { count: childrenInput.length, label },
    });
  }

  return childrenInput[0];
};

/** 收集可选文本或绘图插槽；空插槽返回 `undefined`，全为纯字符串时拼接为字符串，否则要求至多包含一个可转换 React 绘图元素 */
const collectOptionalTextOrSlot = (
  children: ReactNode,
  label: string,
  embedIdPrefix: string,
): string | InputChild | undefined => {
  const nodes = flattenLegendNodes(children);
  if (nodes.length === 0) return undefined;
  if (nodes.every(node => typeof node === 'string')) return nodes.join('');
  if (nodes.length !== 1 || !isConvertibleElement(nodes[0])) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: `${label} must contain plain text or at most one convertible React element.`,
      details: { count: nodes.length, label },
    });
  }

  const input = convertReactToInputScene(nodes[0], { embedIdPrefix });
  const childrenInput = input.children;
  if (childrenInput.length !== 1) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: `${label} must contain at most one authoring child.`,
      details: { count: childrenInput.length, label },
    });
  }

  return childrenInput[0];
};

/** 解析离散条目形态 `Legend` 的直接子元素，提取可选标题与按序排列的离散条目；出现重复 `LegendTitle`、非法子元素或非法插槽时抛出 `AuthoringInvalid` 错误 */
export const convertLegendItemsChildren = (
  children: ReactNode,
  context: ReactInputEmbedContext,
): LegendItemsChildren => {
  let title: string | InputChild | undefined;
  const items: LegendItemsChildren['items'] = [];

  for (const [index, child] of flattenLegendNodes(children).entries()) {
    if (isValidElement<LegendTitleProps>(child) && child.type === LegendTitle) {
      if (title !== undefined) {
        throw new RetikzStandardError({
          code: RetikzStandardErrorCode.AuthoringInvalid,
          message: 'Legend accepts at most one LegendTitle.',
          details: { form: 'items', marker: 'LegendTitle' },
        });
      }

      const slot = collectRequiredTextOrSlot(child.props.children, 'LegendTitle', `${context.id}:title`);
      title = slot;

      continue;
    }

    if (isValidElement<LegendItemProps>(child) && child.type === LegendItem) {
      const sample = collectRequiredSlot(
        child.props.sample,
        'LegendItem sample',
        `${context.id}:items:${index}:sample`,
      );
      const label = collectOptionalTextOrSlot(
        child.props.children,
        'LegendItem label',
        `${context.id}:items:${index}:label`,
      );

      items.push({
        ...(child.props.itemKey === undefined ? {} : { key: child.props.itemKey }),
        sample,
        ...(label === undefined ? {} : { label }),
      });
      continue;
    }

    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: 'Items Legend accepts only LegendTitle and LegendItem as direct children.',
      details: { form: 'items' },
    });
  }

  return { ...(title === undefined ? {} : { title }), items };
};

/** 解析连续色带形态 `Legend` 的直接子元素，提取可选标题、唯一连续样本与刻度列表；缺少或重复 `LegendRamp`、重复 `LegendTitle` 或存在非法子元素/插槽时抛出 `AuthoringInvalid` 错误 */
export const convertLegendRampChildren = (children: ReactNode, context: ReactInputEmbedContext): LegendRampChildren => {
  let title: string | InputChild | undefined;
  let sample: InputChild | undefined;
  const ticks: LegendRampChildren['ticks'] = [];

  for (const [index, child] of flattenLegendNodes(children).entries()) {
    if (isValidElement<LegendTitleProps>(child) && child.type === LegendTitle) {
      if (title !== undefined) {
        throw new RetikzStandardError({
          code: RetikzStandardErrorCode.AuthoringInvalid,
          message: 'Legend accepts at most one LegendTitle.',
          details: { form: 'ramp', marker: 'LegendTitle' },
        });
      }

      const slot = collectRequiredTextOrSlot(child.props.children, 'LegendTitle', `${context.id}:title`);
      title = slot;

      continue;
    }

    if (isValidElement<LegendRampProps>(child) && child.type === LegendRamp) {
      if (sample !== undefined) {
        throw new RetikzStandardError({
          code: RetikzStandardErrorCode.AuthoringInvalid,
          message: 'Ramp Legend requires exactly one LegendRamp.',
          details: { form: 'ramp', marker: 'LegendRamp' },
        });
      }

      const slot = collectRequiredSlot(child.props.children, 'LegendRamp', `${context.id}:ramp`);
      sample = slot;

      continue;
    }

    if (isValidElement<LegendTickProps>(child) && child.type === LegendTick) {
      const label = collectOptionalTextOrSlot(
        child.props.children,
        'LegendTick label',
        `${context.id}:ticks:${index}:label`,
      );

      ticks.push({
        ...(child.props.itemKey === undefined ? {} : { key: child.props.itemKey }),
        offset: child.props.offset,
        ...(label === undefined ? {} : { label }),
      });
      continue;
    }

    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: 'Ramp Legend accepts only LegendTitle, LegendRamp, and LegendTick as direct children.',
      details: { form: 'ramp' },
    });
  }

  if (sample === undefined) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: 'Ramp Legend requires exactly one LegendRamp.',
      details: { form: 'ramp', marker: 'LegendRamp' },
    });
  }

  return { ...(title === undefined ? {} : { title }), sample, ticks };
};
