import { defineComposite } from '@retikz/core';
import type { CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../../_shared';
import { StandardCollectionType } from '../constants';
import { prepareTree, layoutTree, composeTree } from './pipeline';
import { TreeSchema } from './schema';
import type { IRTree } from './schema';

/** 调用 `createTree` 创建树时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputTreeConfig = Omit<IRTree, 'namespace' | 'type'>;

/** 树（Tree）复合组件的注册定义，关联 `TreeSchema` 输入校验与有序子树布局编译流程 */
export const treeDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Tree,
  schema: TreeSchema,
  prepare: prepareTree,
  layout: layoutTree,
  compose: composeTree,
});

/**
 * 创建树组件声明对象的类型辅助函数，自动补齐 `namespace` 与 `type` 并保留原始声明字段与递归子节点结构
 * @param input 除命名空间与节点类型外的树声明，需包含 `root`
 * @returns 完整的树声明对象，嵌套节点与输入共享引用，不在此阶段执行校验或填充默认值
 */
export const createTree = (input: InputTreeConfig): IRTree => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Tree,
});

/** 树复合组件的依赖提供者，供宿主按需注册树定义；树节点和连线直接复用核心内置能力，如需扩展节点形状由宿主按需装配 */
export const treeProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Tree },
  makeDefinition: () => treeDefinition,
};

/** 树复合组件的完整能力贡献 */
export const treeProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([treeProvider.key]),
  providers: Object.freeze([treeProvider]),
});
