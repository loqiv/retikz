import type { AnyCompositeDefinition, IRChild } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import type { CompileOptions, ExecuteOptions } from '@retikz/reconciler';

import { compileTestResult } from './compilation';

/** 在正常编译回调中读取根组件声明的分配，不改变输入或增加布局试算 */
export const compileMeasured = (child: IRChild, options: CompileOptions, execution: ExecuteOptions = {}) => {
  if (!('namespace' in child)) throw new Error('Expected composite fixture');
  const definition = options.composites?.find(
    entry => entry.namespace === child.namespace && entry.type === child.type,
  );
  if (definition === undefined) throw new Error('Missing test composite definition');
  let allocationBounds: Readonly<BoundsRect> | undefined;
  let depth = 0;
  const measuredDefinition: AnyCompositeDefinition = {
    ...definition,
    layout: (...args) => {
      depth++;
      try {
        const result = definition.layout(...args);
        if (depth === 1 && result.kind === 'layout') allocationBounds = result.layout.allocationBounds;
        return result;
      } finally {
        depth--;
      }
    },
  };
  const result = compileTestResult(
    { version: 1, type: 'scene', children: [child] },
    { ...options, composites: options.composites?.map(entry => (entry === definition ? measuredDefinition : entry)) },
    execution,
  );
  if (allocationBounds === undefined) throw new Error('No declared allocation');
  return { ...result, allocationBounds };
};
