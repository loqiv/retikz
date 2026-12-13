import type { IRChild, IRNode, IRPathBase, IRScope } from '@retikz/core';

/** 区分具有子树的 Core Scope 和同名扩展 */
export const isIRScope = (child: IRChild): child is IRScope => child.type === 'scope' && 'children' in child;

/** 区分具有位置的 Core Node 和同名扩展 */
export const isIRNode = (child: IRChild): child is IRNode => child.type === 'node' && 'position' in child;

/** 区分具有步骤序列的 Core Path 和同名扩展 */
export const isIRPath = (child: IRChild): child is IRPathBase => child.type === 'path' && 'children' in child;
