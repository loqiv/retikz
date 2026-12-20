import type { ValueOf } from '@retikz/foundation';
import type { ReactElement, ReactNode } from 'react';

import { RetikzReactError, RetikzReactErrorCode } from '../error';
import { readInputEmbedAdapter } from './embed';

/** Kernel 组件的展示名称；其中图元标记也用于 JSX 收集 */
export const KernelDisplayName = {
  Coordinate: 'RetikzKernelCoordinate',
  Draw: 'RetikzKernelDraw',
  Layout: 'RetikzKernelLayout',
  Node: 'RetikzKernelNode',
  NodeLabel: 'RetikzKernelNodeLabel',
  Path: 'RetikzKernelPath',
  PathLabel: 'RetikzKernelPathLabel',
  Scope: 'RetikzKernelScope',
  Step: 'RetikzKernelStep',
  StepLabel: 'RetikzKernelStepLabel',
  Text: 'RetikzKernelText',
} as const;

export type KernelDisplayName = ValueOf<typeof KernelDisplayName>;

/** 取 React 元素 type 上的 displayName；type 为字符串时直接返回，用于识别 Kernel/Sugar 组件 */
export const getDisplayName = (element: ReactElement): string | undefined => {
  const type = element.type as { displayName?: string } | string;
  return typeof type === 'string' ? type : type.displayName;
};

/** 判断一个函数 type 是否为 React class 组件 */
export const isClassComponent = (type: unknown): boolean =>
  typeof type === 'function' &&
  (type as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent !== undefined;

/** 取得 React 元素用于诊断的可读名称 */
export const componentLabel = (element: ReactElement): string => {
  const displayName = getDisplayName(element);
  if (displayName !== undefined) return displayName;
  if (typeof element.type === 'function') return element.type.name || 'Anonymous';
  return typeof element.type === 'symbol' ? String(element.type) : 'Unknown';
};

/** 仅允许在内层静态收集位置展开纯函数包装组件，拒绝类组件与已标记的 Tier 2 嵌入组件且不执行其组件体 */
export const expandNestedComponent = (element: ReactElement, ownerLabel: string): ReactNode | undefined => {
  if (typeof element.type !== 'function') return undefined;
  if (isClassComponent(element.type)) {
    throw new RetikzReactError(
      RetikzReactErrorCode.Kernel,
      `[retikz] ${ownerLabel} children 含类组件 <${componentLabel(element)}>。Kernel / Sugar 组件必须是函数组件`,
    );
  }
  if (readInputEmbedAdapter(element.type) !== null) {
    throw new RetikzReactError(
      RetikzReactErrorCode.Kernel,
      `[retikz] ${ownerLabel} children 不支持直接嵌套嵌入组件 <${componentLabel(element)}>`,
    );
  }
  return (element.type as (props: unknown) => ReactNode)(element.props);
};

/** 保留仅配置时的标签形态，子标签按声明顺序追加 */
export const mergeLabels = <TLabel extends object>(
  configured: TLabel | Array<TLabel> | undefined,
  children: Array<TLabel>,
): TLabel | Array<TLabel> | undefined => {
  if (children.length === 0) return configured;
  if (configured === undefined) return children.length === 1 ? children[0] : children;
  return Array.isArray(configured) ? [...configured, ...children] : [configured, ...children];
};
