import type { BranchDiagramOptions, InputBranch, InputBranchNode } from '@retikz/lane-vanilla/branch';
import type { ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { ReactNode } from 'react';
import { isValidElement } from 'react';

import type { LaneLayoutHostProps } from '../_lane';
import { laneLayoutHostPropKeys, visitLaneChildren } from '../_lane';
import { RetikzLaneReactError, RetikzLaneReactErrorCode } from '../errors';
import { Branch } from './Branch';
import { BranchNode } from './BranchNode';

/** `<BranchDiagram>` 组件属性，支持独立渲染时的 `<Layout>` 宿主属性与自定义扩展定义 */
export type BranchDiagramProps = Omit<BranchDiagramOptions, 'nodes' | 'branches' | 'key'> &
  ReactItemKeyProps &
  LaneLayoutHostProps & {
    /** 平级排列的 `<BranchNode>` 与 `<Branch>` 声明（支持 `Fragment` 分组） */
    children?: ReactNode;
  };

/** 收集 `<BranchDiagram>` 属性与平级 `<BranchNode>` / `<Branch>` 子节点并组装为 `BranchDiagramOptions`。嵌入模式传入独立宿主属性或包含非法子节点时抛出 `RetikzLaneReactError` */
export const collectBranchDiagramInput = (
  props: BranchDiagramProps,
  rejectHostProps: boolean,
): BranchDiagramOptions => {
  if (rejectHostProps) {
    const invalidHostProps = laneLayoutHostPropKeys.filter(key => Object.hasOwn(props, key));
    if (invalidHostProps.length > 0) {
      throw new RetikzLaneReactError({
        code: RetikzLaneReactErrorCode.BranchHostPropsInvalid,
        message: `Embedded BranchDiagram host properties (${invalidHostProps.join(', ')}) belong on the outer Layout.`,
        details: { label: 'BranchDiagram', reason: 'invalid-authoring', received: invalidHostProps },
      });
    }
  }

  const { children, authoring: _authoring, ...input } = mapReactItemKey(props);
  void _authoring;
  for (const key of laneLayoutHostPropKeys) Reflect.deleteProperty(input, key);

  const nodes: Array<InputBranchNode> = [];
  const branches: Array<InputBranch> = [];
  visitLaneChildren(children, child => {
    if (isValidElement<InputBranchNode>(child) && child.type === BranchNode) {
      nodes.push({ ...child.props });
      return;
    }

    if (isValidElement<InputBranch>(child) && child.type === Branch) {
      branches.push({ ...child.props });
      return;
    }

    const received = isValidElement(child)
      ? typeof child.type === 'string'
        ? child.type
        : child.type.name || 'Component'
      : typeof child;
    throw new RetikzLaneReactError({
      code: RetikzLaneReactErrorCode.BranchChildInvalid,
      message: `BranchDiagram only accepts flat BranchNode and Branch declarations (received ${received}).`,
      details: { label: 'BranchDiagram', reason: 'invalid-authoring', received: [received] },
    });
  });

  return { ...input, nodes, branches };
};

/** 将嵌入在 `<Layout>` 内的 `<BranchDiagram>` 属性转换为 Vanilla 嵌入配置。传入独立宿主属性或非法子节点时抛出 `RetikzLaneReactError` */
export const createBranchDiagramInput = (
  props: Readonly<Record<string, unknown>>,
  _context: ReactInputEmbedContext,
): BranchDiagramOptions => {
  void _context;
  return collectBranchDiagramInput(props, true);
};
