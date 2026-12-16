import type { InputBranchNode } from '@retikz/lane-vanilla/branch';
import type { FC } from 'react';

import { LaneDisplayName } from '../display-name';

/** `<BranchNode>` 声明组件属性 */
export type BranchNodeProps = InputBranchNode;

/** 在 `<BranchDiagram>` 内声明一个共享分支节点，其最终坐标由分支布局算法计算 */
export const BranchNode: FC<BranchNodeProps> = () => null;
BranchNode.displayName = LaneDisplayName.BranchNode;
