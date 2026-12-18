import type { AnyCompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { ProviderCapability } from '@retikz/core';

/** 为布局复合组件定义创建不可变的 Core 依赖提供者 */
export const createLayoutCompositeProvider = (definition: AnyCompositeDefinition): CoreDependencyProvider =>
  Object.freeze({
    key: Object.freeze({
      capability: ProviderCapability.Composite,
      namespace: definition.namespace,
      type: definition.type,
    }),
    makeDefinition: () => definition,
  });
