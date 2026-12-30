import type { CoreDependencyProvider } from '@retikz/core';
import { defineComposite } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../../_shared';
import { StandardPresentationType } from '../_shared/constants';
import { buildGridScope } from './pipeline';
import { resolveGrid } from './resolve';
import { GridSchema } from './schema';
import type { IRGrid } from './schema';

/** 创建网格复合图元时的作者输入类型，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputGridConfig = Omit<IRGrid, 'namespace' | 'type'>;

/** 网格复合图元的核心能力定义，关联校验模式与下沉编译入口 */
export const gridDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardPresentationType.Grid,
  schema: GridSchema,
  prepare: resolveGrid,
  layout: ({ bounds, border }, request) => {
    const padding = border?.padding ?? 0;
    const x = bounds.minX - padding,
      y = bounds.minY - padding,
      width = bounds.maxX + padding - x,
      height = bounds.maxY + padding - y;
    if (request.kind === 'contribution') {
      const { axis } = request;
      return {
        kind: 'contribution',
        contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
      };
    }
    return { kind: 'layout', layout: { allocationBounds: { x, y, width, height }, outputInput: undefined } };
  },
  compose: grid => ({ children: [buildGridScope(grid)] }),
});

/**
 * 构造持久化的网格复合图元
 * @param input 网格的边界、线条、可选外框及作用域配置
 * @returns 附带标准命名空间与 `'grid'` 类型标识的网格复合图元
 */
export const createGrid = (input: InputGridConfig): IRGrid => ({
  namespace: STANDARD_NAMESPACE,
  type: StandardPresentationType.Grid,
  ...input,
});

/** 向核心编译管线注册网格复合图元的依赖提供器 */
export const gridProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'composite', namespace: gridDefinition.namespace, type: gridDefinition.type }),
  makeDefinition: () => gridDefinition,
});
