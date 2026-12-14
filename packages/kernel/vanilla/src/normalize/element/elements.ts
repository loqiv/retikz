import type { IRCoordinate, IRNode, IRScope } from '@retikz/core';

import type { InputChild } from '../scene';

/** 作者侧命名坐标输入 */
export type InputCoordinate = IRCoordinate & {
  /** 归一化时保留的作者元数据，不进入 Core IR */
  authoring?: unknown;
};

/** 作者侧节点输入 */
export type InputNode = IRNode & {
  /** 归一化时保留的作者元数据，不进入 Core IR */
  authoring?: unknown;
};

/** 作者侧 Scope 输入 */
export type InputScope = Omit<IRScope, 'children'> & {
  /** 当前作用域内按声明顺序处理的子图元 */
  children: ReadonlyArray<InputChild>;
  /** 归一化时保留的作者元数据，不进入 Core IR */
  authoring?: unknown;
};

/** 将作者侧节点输入组装为 Source IR */
export const normalizeNode = (input: InputNode): IRNode => {
  if (!('authoring' in input)) return input;
  const { authoring: _authoring, ...node } = input;
  return node;
};
