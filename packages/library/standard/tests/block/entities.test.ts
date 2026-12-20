import type { CompositeLayout, IRScene, LayoutChildHandle } from '@retikz/core';
import {
  CompositeBaseSchema,
  createCompositeInputBindings,
  defineComposite,
  resolveCoreProviderDependencies,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import {
  codeEntityProviderContribution,
  createClassBlock,
  createFunctionBlock,
  createInstanceBlock,
  createLogicBlock,
  createModuleBlock,
  createObjectBlock,
  createPackageBlock,
  createTypeBlock,
} from '../../src/block';
import { compileTestResult } from '../helpers/compilation';

const preparedLeaf = defineComposite({
  namespace: 'fixture',
  type: 'entity-prepared',
  schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('entity-prepared') }),
  prepare: (_, ctx) =>
    ctx.getOrCreateChild('label', () => ({ type: 'node', position: [0, 0], text: String(ctx.runtimeInput) })),
  layout: (child, request, ctx) => {
    if (request.kind === 'contribution') {
      const probe = ctx.tryMeasureChild(child, request.proposal, request.axis);
      if (probe.kind === 'failed') return ctx.raise(probe.failure);
      return { kind: 'contribution', contribution: probe.result };
    }
    const probe = ctx.tryLayoutChild(child, request.proposal);
    if (probe.kind === 'failed') return ctx.raise(probe.failure);
    return {
      kind: 'layout',
      layout: {
        allocationBounds: ctx.getAllocationBounds(probe.result),
        placements: [{ layout: probe.result }],
        outputInput: probe.result,
      },
    };
  },
  compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
    children: [ctx.placeChild(outputInput)],
  }),
});

const entityOptions = resolveCoreProviderDependencies({
  contributions: [codeEntityProviderContribution],
});

describe('内置代码实体主责包编译契约', () => {
  it('全部 8 个内置代码实体正确编译展开、应用默认强调色且支持可见性、分区排序与显式 color 覆盖', () => {
    const cases = [
      {
        ir: createObjectBlock({ name: 'cfg', attributes: [{ name: 'retry', value: 3 }] }),
        badge: 'Object',
        color: '#2563eb',
        expected: ['cfg', 'retry', '3'],
      },
      {
        ir: createTypeBlock({ name: 'Status', definition: 'ok | fail', templates: ['T'] }),
        badge: 'Type',
        color: '#2563eb',
        expected: ['Status', 'ok | fail', 'T'],
      },
      {
        ir: createClassBlock({
          name: 'Cache',
          attributes: [{ name: 'size', visibility: 'private', type: 'number' }],
          methods: [{ name: 'get', visibility: 'public', returns: 'V' }],
          sectionOrder: ['methods', 'attributes'],
          hiddenSectionTitles: ['attributes'],
        }),
        badge: 'Class',
        color: '#15803d',
        expected: ['Cache', '- size', '+ get', '(): V'],
      },
      {
        ir: createInstanceBlock({
          name: 'cache',
          className: 'Cache',
          constructors: [{ params: ['128'] }],
        }),
        badge: 'Instance',
        color: '#15803d',
        expected: ['cache: Cache', '(128)'],
      },
      {
        ir: createFunctionBlock({
          name: 'parse',
          params: [{ name: 'raw', type: 'string' }],
          body: ['tokenize', { label: 'emit', value: 'ast' }],
          returns: 'Ast',
        }),
        badge: 'Function',
        color: '#c2410c',
        expected: ['parse', 'raw', 'string', 'tokenize', 'emit', 'Ast'],
      },
      {
        ir: createLogicBlock({
          name: 'dispatch',
          body: [{ label: 'case', value: 'route' }],
        }),
        badge: 'Logic',
        color: '#7c3aed',
        expected: ['dispatch', 'case', 'route'],
      },
      {
        ir: createPackageBlock({
          name: '@retikz/standard',
          entries: [{ name: '.', value: 'root' }],
        }),
        badge: 'Package',
        color: '#7c3aed',
        expected: ['@retikz/standard', 'root'],
      },
      {
        ir: createModuleBlock({
          name: 'block',
          exports: [{ name: 'fn', value: 'createBlock' }],
        }),
        badge: 'Module',
        color: '#7c3aed',
        expected: ['block', 'createBlock'],
      },
    ] as const;

    for (const entry of cases) {
      const result = compileTestResult({ type: 'scene', version: 1, children: [entry.ir] }, entityOptions);
      const json = JSON.stringify(result.scene);
      expect(json).toContain(entry.badge);
      expect(json).toContain(entry.color);
      for (const token of entry.expected) expect(json).toContain(token);
    }

    const customColored = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [createFunctionBlock({ name: 'explicit', color: '#00c0c0', body: 'ok' })],
      },
      entityOptions,
    );
    expect(JSON.stringify(customColored.scene)).toContain('#00c0c0');
  });

  it('functionBlock 与 logicBlock 通过 transferChild 转交嵌套 body 槽位的 runtimeInput', () => {
    const embedded = { namespace: 'fixture', type: 'entity-prepared' };
    const fnScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [createFunctionBlock({ name: 'run', body: ['step', embedded] })],
    };
    const fnResult = compileTestResult(fnScene, {
      ...entityOptions,
      composites: [...(entityOptions.composites ?? []), preparedLeaf],
      compositeInputs: createCompositeInputBindings(fnScene, [
        { path: ['children', 0, 'body', 1], input: 'fn-body-runtime' },
      ]),
    });
    expect(JSON.stringify(fnResult.scene)).toContain('fn-body-runtime');

    const logicScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        createLogicBlock({
          name: 'pipeline',
          body: { sections: [{ title: 'S1', items: [embedded] }] },
        }),
      ],
    };
    const logicResult = compileTestResult(logicScene, {
      ...entityOptions,
      composites: [...(entityOptions.composites ?? []), preparedLeaf],
      compositeInputs: createCompositeInputBindings(logicScene, [
        { path: ['children', 0, 'body', 'sections', 0, 'items', 0], input: 'logic-section-runtime' },
      ]),
    });
    expect(JSON.stringify(logicResult.scene)).toContain('logic-section-runtime');
  });

  it('未注册 codeEntityProviderContribution 时发出未注册诊断', () => {
    const warnings: Array<string> = [];
    compileTestResult(
      { type: 'scene', version: 1, children: [createObjectBlock({ name: 'unregistered' })] },
      { composites: [], onWarn: warning => warnings.push(warning.code) },
    );
    expect(warnings).toContain('COMPOSITE_NOT_REGISTERED');
  });

  it('内置代码实体保留 ADR-047 四色默认强调色并允许显式 color 覆盖', () => {
    const resolved = resolveCoreProviderDependencies({ contributions: [codeEntityProviderContribution] });
    const cases: Array<[IRScene['children'][number], string]> = [
      [createObjectBlock({ name: 'obj' }), '#2563eb'],
      [createTypeBlock({ name: 'T' }), '#2563eb'],
      [createClassBlock({ name: 'Cls' }), '#15803d'],
      [createInstanceBlock({ name: 'inst' }), '#15803d'],
      [createFunctionBlock({ name: 'fn' }), '#c2410c'],
      [createLogicBlock({ name: 'rule' }), '#7c3aed'],
      [createPackageBlock({ name: 'pkg' }), '#7c3aed'],
      [createModuleBlock({ name: 'mod' }), '#7c3aed'],
    ];

    for (const [node, expectedColor] of cases) {
      const result = compileTestResult({ type: 'scene', version: 1, children: [node] }, resolved);
      expect(JSON.stringify(result.scene)).toContain(expectedColor);
    }

    const overridden = compileTestResult(
      { type: 'scene', version: 1, children: [createClassBlock({ name: 'Custom', color: '#0f766e' })] },
      resolved,
    );
    expect(JSON.stringify(overridden.scene)).toContain('#0f766e');
    expect(JSON.stringify(overridden.scene)).not.toContain('#15803d');
  });
});
