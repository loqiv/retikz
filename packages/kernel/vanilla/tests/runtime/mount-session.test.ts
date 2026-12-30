// @vitest-environment jsdom
import type { CssColorValue, IRScene } from '@retikz/core';
import { CompositeBaseSchema, CssColorSchema, defineComposite } from '@retikz/core';
import type { SceneCommit, ReconcilerPreparedCommit } from '@retikz/reconciler';
import type * as RenderModule from '@retikz/render';
import type { InputRenderRuntimeConfig, RenderTarget, RenderTargetOptions } from '@retikz/render';
import { RetikzRenderError, RetikzRenderErrorCode } from '@retikz/render';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { literal, enum as zodEnum } from 'zod';

import type { InputEmbedAdapter, InputScene } from '../../src';
import { embed, SceneRuntime } from '../../src';
import type { MountOptions } from '../../src/dom';
import { mountSceneView } from '../../src/dom';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

let createRenderTargetOverride: ((input: RenderTargetOptions) => RenderTarget) | undefined;

vi.mock('@retikz/render', async importOriginal => {
  const actual = await importOriginal<typeof RenderModule>();
  return {
    ...actual,
    createRenderTarget: (input: RenderTargetOptions) =>
      createRenderTargetOverride ? createRenderTargetOverride(input) : actual.createRenderTarget(input),
  };
});

const source = (fill: CssColorValue): IRScene => ({
  version: 1,
  type: 'scene',
  children: [
    {
      type: 'node',
      id: 'changed',
      position: [0, 0],
      shape: 'rectangle',
      style: { fill },
    },
    {
      type: 'node',
      id: 'stable',
      position: [40, 0],
      shape: 'rectangle',
      style: { fill: '#ffffff' },
    },
  ],
});

const createRecordingContext = (): CanvasRenderingContext2D => {
  const target: Record<string | symbol, unknown> = {
    canvas: null,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
  };
  return new Proxy(target, {
    get(value, key) {
      if (key in value) return value[key];
      return () => undefined;
    },
    set(value, key, next) {
      value[key] = next;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

/** 构造只保留 committed snapshot 的测试 RenderTarget 覆盖器，用于 adapter transaction 测试 */
const useMemoryRenderTarget = (
  failUpdate: boolean | (() => boolean) = false,
  onConfig?: (config: InputRenderRuntimeConfig) => void,
  onPatch?: (patch: unknown) => void,
  onDispose?: () => void,
  onFrame?: (snapshot: SceneCommit) => void,
  failMount: boolean | (() => boolean) = false,
  onCreate?: () => void,
): void => {
  createRenderTargetOverride = (input: RenderTargetOptions): RenderTarget => {
    onCreate?.();
    let current: SceneCommit | undefined;
    let disposed = false;

    const prepare = (message: SceneCommit): ReconcilerPreparedCommit => {
      if (disposed) throw new Error('Processing controller is disposed');
      if (!current && (typeof failMount === 'function' ? failMount() : failMount)) {
        throw new RetikzRenderError({
          code: RetikzRenderErrorCode.RuntimeRendererPrepareFailed,
          cause: new Error('expected mount failure'),
        });
      }
      if (current) onPatch?.(message);
      onConfig?.(input.configuration());
      if (current !== undefined) {
        const shouldFail = typeof failUpdate === 'function' ? failUpdate() : failUpdate;
        if (shouldFail) {
          throw new RetikzRenderError({
            code: RetikzRenderErrorCode.RuntimeRendererPrepareFailed,
            cause: new Error('expected update failure'),
          });
        }
      }

      const previous = current;
      return Object.freeze({
        commit: () => {
          current = message;
          onFrame?.(message);
        },
        rollback: () => {
          current = previous;
        },
        dispose: () => undefined,
      });
    };

    return {
      target: {
        prepare,
        dispose: () => {
          if (disposed) return;
          current = undefined;
          onDispose?.();
          disposed = true;
        },
      },
      read: () => {
        if (current === undefined) {
          throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchSnapshotMismatch });
        }
        return {
          snapshot: {
            revision: current.revision,
            scene:
              current.kind === 'snapshot'
                ? current.scene
                : {
                    layout: { x: 0, y: 0, width: 0, height: 0 },
                    primitives: [],
                    resources: { paints: [], clips: [] },
                    animations: [],
                  },
            root: { path: ['root'] },
            topology: [],
          },
        };
      },
    };
  };
};

const datasetCompositeSchema = CompositeBaseSchema.extend({
  namespace: literal('fixture'),
  type: literal('datasetBox'),
});

const makeDatasetDefinition = (contributions: ReadonlyArray<{ color: string }>) =>
  defineComposite({
    namespace: 'fixture',
    type: 'datasetBox',
    schema: datasetCompositeSchema,
    prepare: declaration => declaration,
    layout: emptyFixtureLayout,
    compose: () => ({
      children: [
        {
          type: 'node',
          id: 'dataset-box',
          position: [0, 0],
          shape: 'rectangle',
          style: { fill: CssColorSchema.parse(contributions[0].color) },
        },
      ],
    }),
  });

const datasetAdapter: InputEmbedAdapter<{ color: string }> = {
  kind: 'fixture-dataset',
  lower: props => ({
    node: { namespace: 'fixture', type: 'datasetBox' },
    providerDependencies: {
      roots: [{ capability: 'composite', namespace: 'fixture', type: 'datasetBox' }],
      providers: [
        {
          key: { capability: 'composite', namespace: 'fixture', type: 'datasetBox' },
          params: { color: props.color },
          makeDefinition: makeDatasetDefinition,
        },
      ],
    },
  }),
};

const datasetScene = (color: string): InputScene => ({
  type: 'scene',
  children: [embed({ adapter: datasetAdapter, id: 'dataset', props: { color } })],
});

beforeEach(() => {
  const context = createRecordingContext();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context);
});

afterEach(() => {
  createRenderTargetOverride = undefined;
  vi.restoreAllMocks();
});

describe('mountSceneView 会话生命周期', () => {
  it('renderer transaction 失败后 session 恢复旧 composite callback', () => {
    const redCompile = vi.fn(() => ({
      children: [
        {
          type: 'node' as const,
          id: 'dataset-box',
          position: [0, 0] as [number, number],
          shape: 'rectangle' as const,
          style: { fill: '#ef4444' as const },
        },
      ],
    }));
    const greenCompile = vi.fn(() => ({
      children: [
        {
          type: 'node' as const,
          id: 'dataset-box',
          position: [0, 0] as [number, number],
          shape: 'rectangle' as const,
          style: { fill: '#22c55e' as const },
        },
      ],
    }));
    const definitions = {
      '#ef4444': defineComposite({
        namespace: 'fixture',
        type: 'datasetBox',
        schema: datasetCompositeSchema,

        prepare: declaration => declaration,
        layout: emptyFixtureLayout,
        compose: redCompile,
      }),
      '#22c55e': defineComposite({
        namespace: 'fixture',
        type: 'datasetBox',
        schema: datasetCompositeSchema,

        prepare: declaration => declaration,
        layout: emptyFixtureLayout,
        compose: greenCompile,
      }),
    } as const;
    const makeDefinition = (contributions: ReadonlyArray<{ color: string }>) =>
      definitions[zodEnum(['#ef4444', '#22c55e']).parse(contributions[0].color)];
    const adapter: InputEmbedAdapter<{ color: string }> = {
      kind: 'fixture-cached-dataset',
      lower: props => ({
        node: { namespace: 'fixture', type: 'datasetBox' },
        providerDependencies: {
          roots: [{ capability: 'composite', namespace: 'fixture', type: 'datasetBox' }],
          providers: [
            {
              key: { capability: 'composite', namespace: 'fixture', type: 'datasetBox' },
              params: { color: props.color },
              makeDefinition,
            },
          ],
        },
      }),
    };
    const cachedDatasetScene = (color: '#ef4444' | '#22c55e'): InputScene => ({
      type: 'scene',
      children: [embed({ adapter, id: 'dataset', props: { color } })],
    });
    let rejectNextUpdate = true;
    useMemoryRenderTarget(() => {
      const reject = rejectNextUpdate;
      rejectNextUpdate = false;
      return reject;
    });
    const view = mountSceneView(document.createElement('div'), cachedDatasetScene('#ef4444'));

    expect(() => view.replace(cachedDatasetScene('#22c55e'))).toThrow(
      /Failed to publish the compilation|RENDER_RUNTIME_RENDERER_PREPARE_FAILED/,
    );
    expect(greenCompile).toHaveBeenCalledTimes(1);

    view.replace(cachedDatasetScene('#ef4444'));

    expect(redCompile).toHaveBeenCalledTimes(2);
  });

  it('作者输入复用本帧嵌入定义，之后可直接提交 IR', () => {
    const container = document.createElement('div');
    const lower = vi.spyOn(datasetAdapter, 'lower');
    const input = datasetScene('#ef4444');
    const view = mountSceneView(container, input);

    expect(view.root.querySelector('rect')?.getAttribute('fill')).toBe('#ef4444');

    expect(lower).toHaveBeenCalledTimes(1);
    view.replace(datasetScene('#22c55e'));

    expect(view.root.querySelector('rect')?.getAttribute('fill')).toBe('#22c55e');
    view.replace(source('#3b82f6'));
    expect(view.root.querySelector('[data-retikz-id="changed"]')?.getAttribute('fill')).toBe('#3b82f6');
    expect(lower).toHaveBeenCalledTimes(2);
    view.dispose();
  });

  it('Composite topology 切换复用 renderer，候选失败时保留已提交状态', () => {
    const frames: Array<SceneCommit> = [];
    const dispose = vi.fn();
    let rejectNextPrepare = false;
    let targetCreateCalls = 0;
    useMemoryRenderTarget(
      () => rejectNextPrepare,
      undefined,
      undefined,
      dispose,
      snapshot => frames.push(snapshot),
      false,
      () => {
        targetCreateCalls += 1;
      },
    );
    const view = mountSceneView(document.createElement('div'), source('#ef4444'));
    const initialCompileResult = view.compileResult;

    view.replace(datasetScene('#22c55e'));

    expect(targetCreateCalls).toBe(1);
    expect(frames).toHaveLength(2);
    expect(Number(frames[1]?.revision)).toBe(Number(frames[0]?.revision) + 1);
    expect(view.compileResult).not.toBe(initialCompileResult);
    expect(view.diagnostics()).toEqual([]);

    const committedFrame = frames.at(-1);
    const committedCompileResult = view.compileResult;
    const committedHtml = view.root.innerHTML;

    rejectNextPrepare = true;

    expect(() => view.replace(source('#3b82f6'))).toThrowError(
      expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeRendererPrepareFailed }),
    );

    expect(frames.at(-1)).toBe(committedFrame);
    expect(view.compileResult).toBe(committedCompileResult);
    expect(view.root.innerHTML).toBe(committedHtml);
    expect(view.diagnostics()).toEqual([
      expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeRendererPrepareFailed }),
    ]);

    view.dispose();
    view.dispose();

    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('重新挂载时使用新配置中的 Composite 定义', () => {
    const schema = CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('box') });
    const definition = (fill: CssColorValue) =>
      defineComposite({
        namespace: 'fixture',
        type: 'box',
        schema,
        prepare: declaration => declaration,
        layout: emptyFixtureLayout,
        compose: () => ({ children: [{ type: 'node', position: [0, 0], shape: 'rectangle', style: { fill } }] }),
      });
    const input: IRScene = { version: 1, type: 'scene', children: [{ namespace: 'fixture', type: 'box' }] };
    const container = document.createElement('div');
    for (const fill of ['#ef4444', '#22c55e'] as const) {
      const view = mountSceneView(container, input, { compile: { composites: [definition(fill)] } });
      try {
        expect(view.root.querySelector('rect')?.getAttribute('fill')).toBe(fill);
      } finally {
        view.dispose();
      }
    }
  });

  it('重新水合不改变 renderer 缺省配置', () => {
    const observedSizes: Array<boolean> = [];
    useMemoryRenderTarget(false, config => observedSizes.push('width' in config || 'height' in config));
    const view = mountSceneView(document.createElement('div'), { type: 'scene', children: source('#fff').children });
    try {
      view.hydrate({ handlers: {} });
      expect(observedSizes).toEqual([false, false]);
    } finally {
      view.dispose();
    }
  });

  it('SVG 与 Canvas session initial mount 各只编译一次', () => {
    const compile = vi.fn(() => ({
      children: [
        {
          type: 'node' as const,
          id: 'compiled-once',
          position: [0, 0] as [number, number],
          shape: 'rectangle',
        },
      ],
    }));
    const composite = defineComposite({
      namespace: 'fixture',
      type: 'compileOnce',
      schema: CompositeBaseSchema.extend({
        namespace: literal('fixture'),
        type: literal('compileOnce'),
      }),
      prepare: declaration => declaration,
      layout: emptyFixtureLayout,
      compose: compile,
    });
    const input: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'fixture', type: 'compileOnce' }],
    };

    for (const renderer of ['svg', 'canvas'] as const) {
      const options: MountOptions = {
        renderer,
        compile: { composites: [composite] },
        width: 100,
        height: 100,
      };
      const view = mountSceneView(document.createElement('div'), input, options);
      expect(view.root.tagName.toLowerCase()).toBe(renderer);
      expect(compile).toHaveBeenCalledTimes(1);
      view.dispose();
      compile.mockClear();
    }
  });

  it('IR SVG 使用 session，并保留未变节点 identity', () => {
    const container = document.createElement('div');
    const view = mountSceneView(container, source('#ef4444'));

    const stable = view.root.querySelector('[data-retikz-id="stable"]');

    view.replace(source('#22c55e'));

    expect(view.root.querySelector('[data-retikz-id="stable"]')).toBe(stable);
    expect(view.diagnostics()).toEqual([]);
  });

  it('session updateStrategy 区分 auto 增量与 full 策略轨迹，replace 仍发布完整快照', () => {
    const fullTraces: Array<string> = [];
    const autoTraces: Array<string> = [];
    const fullPatches: Array<unknown> = [];
    const fullRuntime = new SceneRuntime(source('#ef4444'), {
      reconciler: {
        mode: 'incremental',
        updateStrategy: 'full',
        trace: event => fullTraces.push(`${event.phase}:${event.outcome}`),
      },
    });
    const autoRuntime = new SceneRuntime(source('#ef4444'), {
      reconciler: {
        mode: 'incremental',
        updateStrategy: 'auto',
        trace: event => autoTraces.push(`${event.phase}:${event.outcome}`),
      },
    });

    const batch = (scopeId: string) => ({
      patched: [
        {
          kind: 'update' as const,
          target: { kind: 'id' as const, scopeId, id: 'changed' },
          input: {
            type: 'node' as const,
            id: 'changed',
            position: [120, 0] as [number, number],
            style: { fill: '#22c55e' as const },
          },
        },
      ],
    });
    fullRuntime.update(batch(fullRuntime.getScopeId([], fullRuntime.current)), fullRuntime.current);
    autoRuntime.update(batch(autoRuntime.getScopeId([], autoRuntime.current)), autoRuntime.current);
    expect(fullTraces).toContain('update:full');
    expect(autoTraces).toContain('update:incremental');
    fullRuntime.dispose();
    autoRuntime.dispose();

    useMemoryRenderTarget(false, undefined, patch => fullPatches.push(patch));
    const fullView = mountSceneView(document.createElement('div'), source('#ef4444'), {
      reconciler: { mode: 'incremental', updateStrategy: 'full' },
    });
    fullPatches.length = 0;
    fullView.replace(source('#22c55e'));

    expect(fullPatches).toEqual([expect.objectContaining({ kind: 'snapshot' })]);
    expect(fullView.diagnostics()).toEqual([]);
    fullView.dispose();
  });

  it('session hydrate 以 contribution transaction 添加和移除 handler', () => {
    const container = document.createElement('div');
    const view = mountSceneView(container, source('#ef4444'));
    const handler = vi.fn();
    const hydration = view.hydrate({ handlers: { changed: { click: handler } } });
    const target = view.root.querySelector('[data-retikz-id="changed"]');
    if (target === null) throw new Error('missing session target');

    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    hydration.dispose();
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('session hydrate 添加失败不泄漏 contribution', () => {
    const container = document.createElement('div');
    const observedConfigs: Array<InputRenderRuntimeConfig> = [];
    let rejectNextUpdate = true;
    useMemoryRenderTarget(
      () => {
        const reject = rejectNextUpdate;
        rejectNextUpdate = false;
        return reject;
      },
      config => observedConfigs.push(config),
    );
    const view = mountSceneView(container, source('#ef4444'));
    const rejected = vi.fn();
    const accepted = vi.fn();

    expect(() => view.hydrate({ handlers: { changed: { click: rejected } } })).toThrow(
      /Failed to publish the compilation|RENDER_RUNTIME_RENDERER_PREPARE_FAILED/,
    );

    view.hydrate({ handlers: { changed: { click: accepted } } });

    expect(observedConfigs.at(-1)?.handlerContributions).toEqual([
      expect.objectContaining({ handlers: { changed: { click: accepted } } }),
    ]);
  });

  it('session hydrate 移除失败时 handle 保持 active 并可重试', () => {
    const container = document.createElement('div');
    const observedContributionCounts: Array<number> = [];
    let rejectNextUpdate = false;
    useMemoryRenderTarget(
      () => {
        const reject = rejectNextUpdate;
        rejectNextUpdate = false;
        return reject;
      },
      config => observedContributionCounts.push(config.handlerContributions?.length ?? 0),
    );
    const view = mountSceneView(container, source('#ef4444'));
    const handler = vi.fn();
    const hydration = view.hydrate({ handlers: { changed: { click: handler } } });

    rejectNextUpdate = true;

    expect(() => hydration.dispose()).toThrow(
      /Failed to publish the compilation|RENDER_RUNTIME_RENDERER_PREPARE_FAILED/,
    );

    hydration.dispose();

    expect(observedContributionCounts).toEqual([0, 1, 0, 0]);
  });

  it('解除注册后可用新的 handlers 接收更新后的事件', () => {
    const container = document.createElement('div');
    const view = mountSceneView(container, source('#ef4444'));
    const first = vi.fn();
    const second = vi.fn();
    const handlers = { changed: { click: first } };
    const original = view.hydrate({ handlers });
    original.dispose();
    view.hydrate({ handlers: { changed: { click: second } } });
    view.replace(source('#22c55e'));
    view.root.querySelector('[data-retikz-id="changed"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    view.dispose();
  });

  it('IR Canvas 使用 session', () => {
    const container = document.createElement('div');
    const session = mountSceneView(container, source('#ef4444'), {
      renderer: 'canvas',
      width: 100,
      height: 100,
    });

    expect(session.compileResult).toBeDefined();

    session.dispose();
  });

  it('完整替换提交 snapshot，不报告局部能力回退', () => {
    const container = document.createElement('div');
    const patches: Array<unknown> = [];
    useMemoryRenderTarget(false, undefined, patch => patches.push(patch));
    const view = mountSceneView(container, source('#ef4444'));

    view.replace(source('#22c55e'));

    expect(patches).toEqual([expect.objectContaining({ kind: 'snapshot' })]);
    expect(view.diagnostics()).toEqual([]);
  });

  it('renderer update 失败时保留已提交的编译结果与非空 DOM 画面，并允许后续重试更新', () => {
    let shouldFailUpdate = true;
    createRenderTargetOverride = (input: RenderTargetOptions): RenderTarget => {
      if (input.backend !== 'svg') throw new Error('expected svg host');
      let current: SceneCommit | undefined;
      return {
        target: {
          prepare: message => {
            if (current !== undefined && shouldFailUpdate) {
              throw new RetikzRenderError({
                code: RetikzRenderErrorCode.RuntimeRendererPrepareFailed,
                cause: new Error('expected dom update failure'),
              });
            }
            const previous = current;
            const previousHtml = input.host.innerHTML;
            return Object.freeze({
              commit: () => {
                current = message;
                input.host.innerHTML = `<g data-revision="${message.revision}"></g>`;
              },
              rollback: () => {
                current = previous;
                input.host.innerHTML = previousHtml;
              },
              dispose: () => undefined,
            });
          },
          dispose: () => {
            current = undefined;
          },
        },
        read: () => {
          if (current === undefined) throw new Error('dom renderer is not committed');
          return {
            snapshot: {
              revision: current.revision,
              scene:
                current.kind === 'snapshot'
                  ? current.scene
                  : {
                      layout: { x: 0, y: 0, width: 0, height: 0 },
                      primitives: [],
                      resources: { paints: [], clips: [] },
                      animations: [],
                    },
              root: { path: ['root'] },
              topology: [],
            },
          };
        },
      };
    };

    const container = document.createElement('div');
    const view = mountSceneView(container, source('#ef4444'), { compile: {} });
    const compileResult = view.compileResult;
    const committedHtml = view.root.innerHTML;
    expect(committedHtml).toBe('<g data-revision="0"></g>');

    expect(() => view.replace(source('#22c55e'))).toThrow(
      /Failed to publish the compilation|RENDER_RUNTIME_RENDERER_PREPARE_FAILED/,
    );
    expect(view.compileResult).toBe(compileResult);
    expect(view.root.innerHTML).toBe(committedHtml);

    // 故障恢复后，同一 view 可以成功提交后续更新并刷新 DOM 画面
    shouldFailUpdate = false;
    view.replace(source('#22c55e'));
    expect(view.compileResult).not.toBe(compileResult);
    expect(view.root.innerHTML).toBe('<g data-revision="1"></g>');
    view.dispose();
  });

  it('session view 重复 dispose 时只重试失败 renderer cleanup', () => {
    const disposeFailure = new Error('dispose failed');
    let remainingFailures = 2;
    const dispose = vi.fn(() => {
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        throw disposeFailure;
      }
    });
    const container = document.createElement('div');
    useMemoryRenderTarget(false, undefined, undefined, dispose);
    const view = mountSceneView(container, source('#ef4444'));

    expect(() => view.dispose()).not.toThrow();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(container.contains(view.root)).toBe(false);
    expect(view.diagnostics()).toEqual([
      expect.objectContaining({ code: 'RECONCILER_CLEANUP_FAILED', cause: disposeFailure }),
    ]);
    expect(() => view.replace(source('#22c55e'))).toThrow('Processing controller is disposed');

    expect(() => view.dispose()).not.toThrow();
    expect(() => view.dispose()).not.toThrow();
    expect(dispose).toHaveBeenCalledTimes(3);
  });
});
