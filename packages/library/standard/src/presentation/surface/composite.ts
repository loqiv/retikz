import type { CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { StandardPresentationType } from '../_shared/constants';
import { prepareSurface, layoutSurface, composeSurface } from './pipeline';
import { SurfaceSchema } from './schema';
import type { IRSurface } from './schema';

/** 调用 `createSurface` 创建承托面板时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputSurfaceConfig = Omit<IRSurface, 'namespace' | 'type'>;

/** 承托面板复合节点的标准定义，声明其输入校验规则与测量编译入口 */
export const surfaceDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardPresentationType.Surface,
  schema: SurfaceSchema,
  prepare: prepareSurface,
  layout: layoutSurface,
  compose: composeSurface,
});

/**
 * 构造标准承托面板的 IR 节点对象，自动填充 `namespace` 与 `type` 标识字段
 * @param input 除命名空间与节点类型外的承托面板配置
 * @returns 可用于文档树或序列化的承托面板 IR 对象
 */
export const createSurface = (input: InputSurfaceConfig): IRSurface => ({
  namespace: STANDARD_NAMESPACE,
  type: StandardPresentationType.Surface,
  ...input,
});

/** 用于向编译器依赖注册表提供承托面板复合节点定义的依赖提供器，声明对路径裁剪能力的依赖 */
export const surfaceProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'composite', namespace: surfaceDefinition.namespace, type: surfaceDefinition.type }),
  dependencies: Object.freeze([pathClipProvider.key]),
  makeDefinition: () => surfaceDefinition,
});

/** 承托面板完整能力贡献，包含面板自身及其依赖的路径裁剪提供器 */
export const surfaceProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([surfaceProvider.key]),
  providers: Object.freeze([surfaceProvider, pathClipProvider]),
});
