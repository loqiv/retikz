import { describe, expect, it } from 'vitest';
import { literal, string } from 'zod';

import type {
  CompositeLayoutContext,
  IRScene,
  IRScope,
  ScenePrimitive,
  TextBlockMeasurer,
  TextBlockMetrics,
  TextMeasurer,
  TexLowerer,
} from '../../../../core/src';
import {
  CompositeBaseSchema,
  defineComposite,
  isContractViolationError,
  LayoutChildProbeKind,
  naturalLayoutProposal,
  RetikzCoreError,
  RetikzCoreErrorCode,
  ThemeMode,
} from '../../../../core/src';
import { ReconcilerMode, SceneReconciler } from '../../../src';
import { compileTestResult, compileTestSnapshot } from '../../helpers/compilation';

const fixedMeasurer: TextMeasurer = (text, font) => ({
  width: text.length * font.size * 0.5,
  height: font.size,
  ascent: font.size * 0.8,
  descent: font.size * 0.2,
});

const sceneOf = (children: IRScene['children']): IRScene => ({
  version: 1,
  type: 'scene',
  children,
});

describe('CompositeLayoutContext.measureTextBlock 复合组件无槽位文本块测量', () => {
  it('继承外层 Scope.defaults.node 文本排版默认，忽略节点几何与绘制默认，并响应 withScope -> withTheme 派生', () => {
    const measured: Record<string, TextBlockMetrics> = {};
    let hasInPrepare = true;
    let hasInCompose = true;

    const probeComposite = defineComposite({
      namespace: 'test',
      type: 'textBlockProbe',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('textBlockProbe'),
      }),
      prepare: (_source, context) => {
        hasInPrepare = 'measureTextBlock' in context;
        return undefined;
      },
      layout: (_structure, _request, context) => {
        measured.inherited = context.measureTextBlock({ text: 'abcd' });
        const scoped = context.withScope({
          defaults: {
            node: {
              style: { font: { size: 30 } },
              layout: { lineHeight: 40 },
            },
          },
        });
        const themedAfterScoped = scoped.withTheme({ mode: ThemeMode.Dark });
        measured.scoped = scoped.measureTextBlock({ text: 'abcd' });
        measured.themedAfterScoped = themedAfterScoped.measureTextBlock({ text: 'abcd' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: measured.inherited.width, height: measured.inherited.height },
            outputInput: undefined,
          },
        };
      },
      compose: (_structure, _selected, context) => {
        hasInCompose = 'measureTextBlock' in context;
        return { children: [] };
      },
    });

    const compileWithDefaults = (nodeDefaults: IRScope['defaults']) =>
      compileTestResult(
        sceneOf([
          {
            type: 'scope',
            defaults: nodeDefaults,
            children: [{ namespace: 'test', type: 'textBlockProbe' }],
          },
        ]),
        { composites: [probeComposite], measureText: fixedMeasurer },
      );

    compileWithDefaults({
      node: {
        style: { font: { size: 20 }, stroke: '#ff0000', fill: '#00ff00', strokeWidth: 10 },
        layout: { lineHeight: 28, padding: 50, margin: 40, minimumSize: 200 },
        scale: 3,
        rotate: 45,
        shape: 'circle',
      },
    });
    const withGeometryDefaults = { ...measured };

    compileWithDefaults({
      node: {
        style: { font: { size: 20 } },
        layout: { lineHeight: 28 },
      },
    });

    expect(hasInPrepare).toBe(false);
    expect(hasInCompose).toBe(false);
    expect(withGeometryDefaults.inherited).toEqual({ width: 40, height: 28 });
    expect(withGeometryDefaults.inherited).toEqual(measured.inherited);
    expect(measured.scoped).toEqual({ width: 60, height: 40 });
    expect(measured.themedAfterScoped).toEqual({ width: 60, height: 40 });
  });

  it('过期上下文及其派生视图调用 measureTextBlock 抛出致命 ContractViolation', () => {
    let leaked!: TextBlockMeasurer;
    let leakedDerived!: TextBlockMeasurer;

    const leaking = defineComposite({
      namespace: 'test',
      type: 'leakingTextBlock',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('leakingTextBlock'),
      }),
      prepare: () => undefined,
      layout: (_structure, _request, context) => {
        leaked = context.measureTextBlock;
        leakedDerived = context.withScope({ defaults: { node: { style: { font: { size: 24 } } } } }).measureTextBlock;
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: () => ({ children: [] }),
    });

    compileTestResult(sceneOf([{ namespace: 'test', type: 'leakingTextBlock' }]), {
      composites: [leaking],
      measureText: fixedMeasurer,
    });

    for (const fn of [leaked, leakedDerived]) {
      let caught: unknown;
      try {
        fn({ text: 'after-layout' });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(RetikzCoreError);
      expect((caught as RetikzCoreError).code).toBe(RetikzCoreErrorCode.ContractViolation);
      expect(isContractViolationError(caught)).toBe(true);
    }
  });

  it('探测期间静默不向诊断收集器发 warning，同一未闭合 $ 在正式输出节点照常发出诊断', () => {
    const withTex: TexLowerer = () => null;
    let probedWidth = 0;

    const silentProbe = defineComposite({
      namespace: 'test',
      type: 'silentProbe',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('silentProbe'),
        emitNode: literal(true).or(literal(false)),
      }),
      prepare: source => source.emitNode,
      layout: (_emit, _request, context) => {
        probedWidth = context.measureTextBlock({ text: 'price $50' }).width;
        context.measureTextBlock({ text: [{ segments: [{ tex: 'x' }] }] });
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: probedWidth, height: 20 }, outputInput: undefined },
        };
      },
      compose: emitNode => ({
        children: emitNode ? [{ type: 'node', position: [0, 0], text: 'price $50' }] : [],
      }),
    });

    const probeOnly = compileTestSnapshot(sceneOf([{ namespace: 'test', type: 'silentProbe', emitNode: false }]), {
      composites: [silentProbe],
      measureText: fixedMeasurer,
      lowerTex: withTex,
    });
    expect(probedWidth).toBe('price $50'.length * 16 * 0.5);
    expect(probeOnly.diagnostics).toEqual([]);

    const withEmit = compileTestSnapshot(sceneOf([{ namespace: 'test', type: 'silentProbe', emitNode: true }]), {
      composites: [silentProbe],
      measureText: fixedMeasurer,
      lowerTex: withTex,
    });
    expect(withEmit.diagnostics.some(warning => warning.code === 'TEXT_TEX_PARSE_ERROR')).toBe(true);
  });

  it('父级真实探测子 Composite 时，宿主普通异常可恢复并切换后备，契约违规则中止编译', () => {
    const childDef = defineComposite({
      namespace: 'test',
      type: 'measureChild',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('measureChild'),
        label: string(),
      }),
      prepare: source => source.label,
      layout: (label, _request, context) => {
        const size = context.measureTextBlock({ text: label });
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: size.width, height: size.height }, outputInput: undefined },
        };
      },
      compose: () => ({ children: [] }),
    });

    const parentDef = defineComposite({
      namespace: 'test',
      type: 'recoverParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('recoverParent'),
        label: string(),
      }),
      prepare: (source, context) => ({
        primary: context.getOrCreateChild('primary', () => ({
          namespace: 'test',
          type: 'measureChild',
          label: source.label,
        })),
        fallback: context.getOrCreateChild('fallback', () => ({
          type: 'node',
          id: 'fallback-node',
          position: [0, 0],
          text: 'safe',
        })),
      }),
      layout: (handles, _request, context) => {
        const primary = context.tryLayoutChild(handles.primary, naturalLayoutProposal);
        if (primary.kind === LayoutChildProbeKind.Resolved) {
          return {
            kind: 'layout',
            layout: {
              allocationBounds: context.getAllocationBounds(primary.result),
              placements: [{ layout: primary.result }],
              outputInput: primary.result,
            },
          };
        }
        const fallback = context.tryLayoutChild(handles.fallback, naturalLayoutProposal);
        if (fallback.kind === LayoutChildProbeKind.Failed) return context.raise(fallback.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(fallback.result),
            placements: [{ layout: fallback.result }],
            outputInput: fallback.result,
          },
        };
      },
      compose: (_handles, { outputInput }, context) => ({
        children: [context.placeChild(outputInput)],
      }),
    });

    const findTextPrimitive = (
      primitives: ReadonlyArray<ScenePrimitive>,
      expectedText: string,
    ): Extract<ScenePrimitive, { type: 'text' }> | undefined => {
      for (const primitive of primitives) {
        if (primitive.type === 'text' && primitive.lines.some(line => line.text === expectedText)) return primitive;
        if (primitive.type === 'group') {
          const nested = findTextPrimitive(primitive.children, expectedText);
          if (nested !== undefined) return nested;
        }
      }
      return undefined;
    };

    // 1) 普通异常可恢复：父级切换 fallback 并实际输出后备文本节点 'safe'
    const recovered = compileTestResult(sceneOf([{ namespace: 'test', type: 'recoverParent', label: 'throw-me' }]), {
      composites: [childDef, parentDef],
      measureText: (text, font) => {
        if (text === 'throw-me') throw new Error('ordinary host failure');
        return fixedMeasurer(text, font);
      },
    });
    expect(findTextPrimitive(recovered.scene.primitives, 'safe')).toBeDefined();

    // 2) 契约违规不可恢复：直接中止整个编译并保持 ContractViolation 错误码
    let fatalError: unknown;
    try {
      compileTestResult(sceneOf([{ namespace: 'test', type: 'recoverParent', label: 'bad-metric' }]), {
        composites: [childDef, parentDef],
        measureText: (text, font) =>
          text === 'bad-metric' ? { width: Number.NaN, height: 10 } : fixedMeasurer(text, font),
      });
    } catch (error) {
      fatalError = error;
    }
    expect(fatalError).toBeInstanceOf(RetikzCoreError);
    expect((fatalError as RetikzCoreError).code).toBe(RetikzCoreErrorCode.ContractViolation);
    expect(isContractViolationError(fatalError)).toBe(true);
  });

  it('纯查询不消费放置权、不登记外部名称依赖，并满足同环境复用、Scope 覆写/重置重算与 replace 换宿主重建三场景', () => {
    let layoutRuns = 0;

    const pureComposite = defineComposite({
      namespace: 'test',
      type: 'pureQueryReuse',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('pureQueryReuse'),
        label: string(),
      }),
      prepare: (_source, context) =>
        context.getOrCreateChild('body', () => ({
          type: 'node',
          position: [0, 0],
          text: 'fixed',
        })),
      layout: (child, _request, context: CompositeLayoutContext) => {
        layoutRuns += 1;
        const queried = context.measureTextBlock({ text: 'alpha' });
        const laid = context.tryLayoutChild(child, naturalLayoutProposal);
        if (laid.kind === LayoutChildProbeKind.Failed) return context.raise(laid.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: queried.width, height: queried.height },
            placements: [{ layout: laid.result }],
            outputInput: { laid: laid.result, width: queried.width },
          },
        };
      },
      compose: (_child, { outputInput }, context) => ({
        children: [
          context.placeChild(outputInput.laid),
          { type: 'node', position: [outputInput.width, 0], text: 'marker' },
        ],
      }),
    });

    const reconciler = new SceneReconciler(
      {
        composites: [pureComposite],
        measureText: fixedMeasurer,
      },
      { mode: ReconcilerMode.Incremental },
    );

    const findMarkerX = (primitives: ReadonlyArray<ScenePrimitive>): number | undefined => {
      for (const primitive of primitives) {
        if (primitive.type === 'text' && primitive.lines.some(line => line.text === 'marker')) return primitive.x;
        if (primitive.type === 'group') {
          const nested = findMarkerX(primitive.children);
          if (nested !== undefined) return nested;
        }
      }
      return undefined;
    };

    try {
      const mountResult = reconciler.mount(
        sceneOf([
          { type: 'node', id: 'unrelated', position: [0, 0], text: 'v1' },
          {
            type: 'scope',
            id: 'holder',
            defaults: { node: { style: { font: { size: 16 } } } },
            children: [{ namespace: 'test', type: 'pureQueryReuse', label: 'initial' }],
          },
        ]),
      );
      expect(layoutRuns).toBe(1);
      expect(findMarkerX(mountResult.compilation.result.scene.primitives)).toBe(40);

      const rootScopeId = reconciler.getScopeId();

      // 场景 1：无关命名节点更新时保持布局复用（未因 measureTextBlock 触发 markTransient，且未登记外部名称依赖）
      reconciler.update({
        patched: [
          {
            kind: 'update',
            target: { kind: 'child', scopeId: rootScopeId, index: 0 },
            input: { type: 'node', id: 'unrelated', position: [100, 0], text: 'v2' },
          },
        ],
      });
      expect(layoutRuns).toBe(1);

      // 场景 2a：外层 Scope.defaults.node 覆写字号后触发重算并输出新尺寸
      const afterOverride = reconciler.update({
        patched: [
          {
            kind: 'update',
            target: { kind: 'child', scopeId: rootScopeId, index: 1 },
            input: {
              type: 'scope',
              id: 'holder',
              defaults: { node: { style: { font: { size: 32 } } } },
              children: [{ namespace: 'test', type: 'pureQueryReuse', label: 'initial' }],
            },
          },
        ],
      });
      expect(layoutRuns).toBe(2);
      expect(findMarkerX(afterOverride.compilation.result.scene.primitives)).toBe(80);

      // 场景 2b：外层 Scope 重置默认后触发重算并回退根字号
      const afterReset = reconciler.update({
        patched: [
          {
            kind: 'update',
            target: { kind: 'child', scopeId: rootScopeId, index: 1 },
            input: {
              type: 'scope',
              id: 'holder',
              defaults: { reset: true },
              children: [{ namespace: 'test', type: 'pureQueryReuse', label: 'initial' }],
            },
          },
        ],
      });
      expect(layoutRuns).toBe(3);
      expect(findMarkerX(afterReset.compilation.result.scene.primitives)).toBe(40);

      // 场景 3：replace(source, options) 更换宿主 measureText 后重建 Weave 并反映新宽度
      const doubleMeasurer: TextMeasurer = (text, font) => ({
        width: text.length * font.size * 2,
        height: font.size,
      });
      const afterReplace = reconciler.replace(
        sceneOf([
          {
            type: 'scope',
            id: 'holder',
            children: [{ namespace: 'test', type: 'pureQueryReuse', label: 'initial' }],
          },
        ]),
        { composites: [pureComposite], measureText: doubleMeasurer },
      );
      expect(layoutRuns).toBe(4);
      expect(findMarkerX(afterReplace.compilation.result.scene.primitives)).toBe(160);
    } finally {
      reconciler.dispose();
    }
  });
});

describe('CompositeContext.defaults 作用域默认只读快照', () => {
  it('在 prepare / layout / compose 暴露继承后的 defaults，随 withScope 更新且过期后拒绝读取', () => {
    const snapshots: Record<string, unknown> = {};
    let expiredContext: CompositeLayoutContext | undefined;

    const defaultsProbe = defineComposite({
      namespace: 'test',
      type: 'defaultsProbe',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('defaultsProbe'),
      }),
      prepare: (_source, context) => {
        snapshots.prepare = context.defaults;
        return undefined;
      },
      layout: (_structure, _request, context) => {
        snapshots.layout = context.defaults;
        snapshots.scoped = context.withScope({
          defaults: { path: { style: { dashOffset: 6 } } },
        }).defaults;
        snapshots.reset = context.withScope({ defaults: { reset: ['path'] } }).defaults;
        expiredContext = context;
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: 10, height: 10 },
            outputInput: undefined,
          },
        };
      },
      compose: (_structure, _selected, context) => {
        snapshots.compose = context.defaults;
        return { children: [] };
      },
    });

    compileTestResult(
      sceneOf([
        {
          type: 'scope',
          defaults: { path: { style: { stroke: '#2563eb', dashOffset: 2 } } },
          children: [{ namespace: 'test', type: 'defaultsProbe' }],
        },
      ]),
      { composites: [defaultsProbe], measureText: fixedMeasurer },
    );

    expect(snapshots.prepare).toMatchObject({ path: { style: { stroke: '#2563eb', dashOffset: 2 } } });
    expect(snapshots.layout).toMatchObject({ path: { style: { stroke: '#2563eb', dashOffset: 2 } } });
    expect(snapshots.compose).toMatchObject({ path: { style: { stroke: '#2563eb', dashOffset: 2 } } });
    expect(snapshots.scoped).toMatchObject({ path: { style: { stroke: '#2563eb', dashOffset: 6 } } });
    expect(snapshots.reset).toEqual({});
    expect(() => expiredContext?.defaults).toThrowError(
      expect.objectContaining({ code: RetikzCoreErrorCode.ContractViolation }),
    );
    try {
      void expiredContext?.defaults;
    } catch (error) {
      expect(isContractViolationError(error)).toBe(true);
    }
  });
});
