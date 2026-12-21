import type { CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { composeCells } from '../_cell';
import { StandardCollectionType } from '../constants';
import { prepareMatrix, layoutMatrix } from './pipeline';
import { MatrixSchema } from './schema';
import type { IRMatrix } from './schema';

/** 调用 `createMatrix` 创建矩阵时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputMatrixConfig = IRMatrix extends infer TItem
  ? TItem extends unknown
    ? Omit<TItem, 'namespace' | 'type'>
    : never
  : never;

/** 矩阵（Matrix）复合组件的注册定义，关联 `MatrixSchema` 输入校验与共享行列轨道的矩形布局编译流程 */
export const matrixDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Matrix,
  schema: MatrixSchema,
  prepare: prepareMatrix,
  layout: layoutMatrix,
  compose: composeCells,
});

/**
 * 创建矩阵组件声明对象的类型辅助函数，自动补齐 `namespace` 与 `type` 并保留原始声明字段
 * @param input 除命名空间与节点类型外的矩阵声明，需包含 `items`、`data`、`skeleton` 三者之一
 * @returns 完整的矩阵声明对象，嵌套字段与输入共享引用，不在此阶段执行校验或填充默认值
 */
export const createMatrix = (input: InputMatrixConfig): IRMatrix => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Matrix,
});

/** 矩阵复合组件的依赖提供者，供宿主按需注册矩阵定义及其单元格裁切所需的路径裁切扩展 */
export const matrixProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Matrix },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => matrixDefinition,
};

/** 矩阵复合组件的完整能力贡献，包含矩阵自身及其依赖的路径裁剪提供者 */
export const matrixProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([matrixProvider.key]),
  providers: Object.freeze([matrixProvider, pathClipProvider]),
});
