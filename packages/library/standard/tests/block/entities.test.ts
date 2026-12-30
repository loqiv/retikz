import type { CompositeLayout, IRScene, LayoutChildHandle } from '@retikz/core';
import {
  categoricalColorAt,
  CompositeBaseSchema,
  createCompositeInputBindings,
  defineComposite,
  getDefaultCoreThemeTokens,
  resolveCoreProviderDependencies,
  ThemeMode,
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
import { textsOf } from '../helpers/scene-primitives';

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
  it('全部 8 个内置代码实体正确编译展开、应用四色主题强调色并支持暗色模式与显式 color 覆盖', () => {
    const lightCategorical = getDefaultCoreThemeTokens(ThemeMode.Light).palette.categorical;
    const darkCategorical = getDefaultCoreThemeTokens(ThemeMode.Dark).palette.categorical;
    const cases = [
      {
        ir: createObjectBlock({ name: 'cfg', attributes: [{ name: 'retry', value: 3 }] }),
        badge: 'Object',
        color: categoricalColorAt(lightCategorical, 0),
        expected: ['cfg', 'retry', '3'],
      },
      {
        ir: createTypeBlock({ name: 'Status', definition: 'ok | fail', templates: ['T'] }),
        badge: 'Type',
        color: categoricalColorAt(lightCategorical, 0),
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
        color: categoricalColorAt(lightCategorical, 2),
        expected: ['Cache', '- size', '+ get', '(): V'],
      },
      {
        ir: createInstanceBlock({
          name: 'cache',
          className: 'Cache',
          constructors: [{ params: ['128'] }],
        }),
        badge: 'Instance',
        color: categoricalColorAt(lightCategorical, 2),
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
        color: categoricalColorAt(lightCategorical, 1),
        expected: ['parse', 'raw', 'string', 'tokenize', 'emit', 'Ast'],
      },
      {
        ir: createLogicBlock({
          name: 'dispatch',
          body: [{ label: 'case', value: 'route' }],
        }),
        badge: 'Logic',
        color: categoricalColorAt(lightCategorical, 7),
        expected: ['dispatch', 'case', 'route'],
      },
      {
        ir: createPackageBlock({
          name: '@retikz/standard',
          entries: [{ name: '.', value: 'root' }],
        }),
        badge: 'Package',
        color: categoricalColorAt(lightCategorical, 7),
        expected: ['@retikz/standard', 'root'],
      },
      {
        ir: createModuleBlock({
          name: 'block',
          exports: [{ name: 'fn', value: 'createBlock' }],
        }),
        badge: 'Module',
        color: categoricalColorAt(lightCategorical, 7),
        expected: ['block', 'createBlock'],
      },
    ] as const;

    for (const entry of cases) {
      const result = compileTestResult({ type: 'scene', version: 1, children: [entry.ir] }, entityOptions);
      const renderedTexts = textsOf(result.scene.primitives).flatMap(item => item.lines.map(line => line.text));
      expect(renderedTexts).toContain(entry.badge);
      for (const token of entry.expected) {
        expect(renderedTexts.some(text => text.includes(token))).toBe(true);
      }
      expect(JSON.stringify(result.scene)).toContain(entry.color);
    }

    const darkClass = compileTestResult(
      {
        type: 'scene',
        version: 1,
        theme: { mode: ThemeMode.Dark },
        children: [createClassBlock({ name: 'DarkCache' })],
      },
      entityOptions,
    );
    expect(JSON.stringify(darkClass.scene)).toContain(categoricalColorAt(darkCategorical, 2));

    const overridden = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [createClassBlock({ name: 'Custom', color: '#0f766e' })],
      },
      entityOptions,
    );
    const overriddenJson = JSON.stringify(overridden.scene);
    expect(overriddenJson).toContain('#0f766e');
    expect(overriddenJson).not.toContain(categoricalColorAt(lightCategorical, 2));
  });

  it('ClassBlock 的 sectionOrder 控制实际渲染纵向顺序且 hiddenSectionTitles 隐藏对应分区标题', () => {
    const result = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createClassBlock({
            name: 'Cache',
            attributes: [{ name: 'size', visibility: 'private', type: 'number' }],
            methods: [{ name: 'get', visibility: 'public', returns: 'V' }],
            sectionOrder: ['methods', 'attributes'],
            hiddenSectionTitles: ['attributes'],
          }),
        ],
      },
      entityOptions,
    );
    const rendered = textsOf(result.scene.primitives).map(item => item.lines.map(line => line.text).join(''));
    const methodIndex = rendered.findIndex(text => text.includes('+ get'));
    const attrIndex = rendered.findIndex(text => text.includes('- size'));
    expect(methodIndex).toBeGreaterThan(-1);
    expect(attrIndex).toBeGreaterThan(methodIndex);
    expect(rendered).toContain('Methods');
    expect(rendered).not.toContain('Attributes');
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
    expect(textsOf(fnResult.scene.primitives).flatMap(item => item.lines.map(line => line.text))).toContain(
      'fn-body-runtime',
    );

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
    expect(textsOf(logicResult.scene.primitives).flatMap(item => item.lines.map(line => line.text))).toContain(
      'logic-section-runtime',
    );
  });
});
