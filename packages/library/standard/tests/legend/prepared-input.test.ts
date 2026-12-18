import { CompositeBaseSchema, createCompositeInputBindings, defineComposite } from '@retikz/core';
import type { IRScene } from '@retikz/core';
import { trackLayoutDefinition } from '@retikz/layout';
import { it, expect } from 'vitest';
import { literal } from 'zod';

import { composeSingleChild, layoutSingleChild } from '../../src/_shared/child';
import { createLegend, legendDefinition } from '../../src/presentation';
import { compileTestResult } from '../helpers/compilation';

it('隔离图例自身的运行时输入，同一子图的两个槽位各自读取绑定', () => {
  const leaf = defineComposite({
    namespace: 'fixture',
    type: 'leaf',
    schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('leaf') }),
    prepare: (_, ctx) => ctx.getOrCreateChild('content', () => ({ type: 'node', text: String(ctx.runtimeInput) })),
    layout: layoutSingleChild,
    compose: composeSingleChild,
  });
  const child = { namespace: 'fixture', type: 'leaf' };
  const source: IRScene = {
    type: 'scene',
    version: 1,
    children: [createLegend({ content: { kind: 'items', items: [{ key: 'entry', sample: child, label: child }] } })],
  };
  const result = compileTestResult(source, {
    composites: [leaf, trackLayoutDefinition, legendDefinition],
    compositeInputs: createCompositeInputBindings(source, [
      // 图例自己的输入不属于内部 Flex，不能解释成 Layout 辅助线配置
      { path: ['children', 0], input: { guides: 'legend-only' } },
      { path: ['children', 0, 'content', 'items', 0, 'sample'], input: 'prepared sample' },
      { path: ['children', 0, 'content', 'items', 0, 'label'], input: 'prepared label' },
    ]),
  });
  expect(JSON.stringify(result.scene)).toContain('prepared sample');
  expect(JSON.stringify(result.scene)).toContain('prepared label');
});
