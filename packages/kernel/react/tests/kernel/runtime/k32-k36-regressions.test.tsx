// @vitest-environment jsdom

import { CompositeBaseSchema, defineComposite } from '@retikz/core';
import type { IRScene } from '@retikz/core';
import { Layout, Node, Path, RetikzReactError, Step, convertReactToInputScene } from '@retikz/react';
import { normalizeScene, SceneRuntime } from '@retikz/vanilla';
import type { AnyInputEmbedAdapter } from '@retikz/vanilla';
import { Component } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react-dom/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { literal } from 'zod';

import { buildElementBatch } from '../../../src/container/element-batch';

describe('K32–K36 React 适配与运行时回归测试', () => {
  it('K32：<Path> 保留 authoring 与箭头简写，归一化与 Vanilla 等价', () => {
    const scene = convertReactToInputScene(
      <Path arrow="->" authoring={{ tag: 'src' }}>
        <Step kind="move" to={[0, 0]} />
        <Step kind="line" to={[40, 0]} />
      </Path>,
    );
    const normalized = normalizeScene(scene);

    expect(normalized.ir.children[0]).toEqual({
      type: 'path',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [40, 0] },
      ],
      arrow: { end: {} },
    });
    expect(normalized.authoringSites).toEqual([
      { kind: 'path', type: 'path', sourcePath: 'children[0].path', authoring: { tag: 'src' } },
    ]);
  });

  it('K35：普通 <Path> 各类空 JSX 写法统一拒绝', () => {
    const cases: Array<ReactNode> = [
      <Path key="null">{null}</Path>,
      <Path key="false">{false}</Path>,
      <Path key="arr">{[]}</Path>,
      <Path key="frag">
        <></>
      </Path>,
    ];

    for (const element of cases) {
      expect(() => convertReactToInputScene(element)).toThrow(RetikzReactError);
    }
  });

  it('K34：内层静态收集拒绝类组件与已标记嵌入组件（不执行组件体），且支持非数组 Iterable 文本', () => {
    class ClassText extends Component {
      render() {
        return 'class-text';
      }
    }

    const embedBody = vi.fn(() => {
      throw new Error('embeddable body must not run');
    });
    const fakeAdapter: AnyInputEmbedAdapter = {
      kind: 'test.embed',
      lower: () => ({
        node: { type: 'node', position: [0, 0] },
        providerDependencies: { roots: [], providers: [] },
      }),
    };
    const MarkedEmbed = Object.assign(embedBody, {
      isTier2Embeddable: true,
      inputEmbedAdapter: fakeAdapter,
      displayName: 'MarkedEmbed',
    });

    expect(() =>
      convertReactToInputScene(
        <Node position={[0, 0]}>
          <ClassText />
        </Node>,
      ),
    ).toThrow(RetikzReactError);
    expect(() =>
      convertReactToInputScene(
        <Path>
          <ClassText />
        </Path>,
      ),
    ).toThrow(RetikzReactError);
    expect(() =>
      convertReactToInputScene(
        <Path>
          <Step kind="move" to={[0, 0]} />
          <Step kind="line" to={[10, 0]}>
            <ClassText />
          </Step>
        </Path>,
      ),
    ).toThrow(RetikzReactError);

    expect(() =>
      convertReactToInputScene(
        <Node position={[0, 0]}>
          <MarkedEmbed />
        </Node>,
      ),
    ).toThrow(RetikzReactError);
    expect(() =>
      convertReactToInputScene(
        <Path>
          <MarkedEmbed />
        </Path>,
      ),
    ).toThrow(RetikzReactError);
    expect(embedBody).not.toHaveBeenCalled();

    const iterableScene = convertReactToInputScene(<Node position={[0, 0]}>{new Set(['a', 'b'])}</Node>);
    expect(iterableScene.children[0]).toMatchObject({ type: 'node', text: 'ab' });
  });

  it('K33：同宿主更新前置 normalizeScene 失败时上报单次诊断、保留旧帧并在恢复后继续渲染', async () => {
    const adapterFailure = new Error('embed lower boom');
    const throwingAdapter: AnyInputEmbedAdapter = {
      kind: 'test.throwing',
      lower: () => {
        throw adapterFailure;
      },
    };
    const ThrowingEmbed = Object.assign(() => null, {
      isTier2Embeddable: true,
      inputEmbedAdapter: throwingAdapter,
      displayName: 'ThrowingEmbed',
    });

    const onDiagnostic = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    await act(() =>
      root.render(
        <Layout onDiagnostic={onDiagnostic}>
          <Node id="frame-1" position={[0, 0]} />
        </Layout>,
      ),
    );
    expect(container.querySelector('[data-retikz-id="frame-1"]')).not.toBeNull();
    expect(onDiagnostic).toHaveBeenCalledTimes(0);

    await act(() =>
      root.render(
        <Layout onDiagnostic={onDiagnostic}>
          <ThrowingEmbed />
        </Layout>,
      ),
    );
    expect(onDiagnostic).toHaveBeenCalledTimes(1);
    expect(onDiagnostic.mock.calls[0][0].severity).toBe('error');
    expect(onDiagnostic.mock.calls[0][0].cause).toBeDefined();
    expect(container.querySelector('[data-retikz-id="frame-1"]')).not.toBeNull();

    await act(() =>
      root.render(
        <Layout onDiagnostic={onDiagnostic}>
          <Node id="frame-3" position={[0, 0]} />
        </Layout>,
      ),
    );
    expect(container.querySelector('[data-retikz-id="frame-3"]')).not.toBeNull();
    expect(onDiagnostic).toHaveBeenCalledTimes(1);

    await act(() => root.unmount());
  });

  it('K36：buildElementBatch 使用 Object.is 区分 -0/+0 并稳定识别 NaN', () => {
    const scene: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'demo', type: 'widget', key: 'w' }],
    };
    const runtime = new SceneRuntime(scene, { reconciler: { mode: 'incremental' } });
    try {
      const negZeroToPosZero = buildElementBatch(
        runtime,
        scene,
        scene,
        [{ path: ['children', 0], input: -0 }],
        [{ path: ['children', 0], input: +0 }],
      );
      expect(negZeroToPosZero?.patched).toHaveLength(1);

      const nanToNan = buildElementBatch(
        runtime,
        scene,
        scene,
        [{ path: ['children', 0], input: Number.NaN }],
        [{ path: ['children', 0], input: Number.NaN }],
      );
      expect(nanToNan?.patched).toHaveLength(0);
    } finally {
      runtime.dispose();
    }
  });

  it('W11：SSR render 期间不触发 compile.onWarn，客户端首次挂载仅触发一次', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const warningIr: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'missing', type: 'widget' }],
    };

    const ssrWarn = vi.fn();
    renderToStaticMarkup(<Layout ir={warningIr} compile={{ onWarn: ssrWarn }} />);
    expect(ssrWarn).not.toHaveBeenCalled();

    const mountWarn = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => {
        root.render(<Layout ir={warningIr} compile={{ onWarn: mountWarn }} />);
      });
      expect(mountWarn).toHaveBeenCalledTimes(1);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('SSR 渲染不触发编译与 CompositeContext.warn 的 onPublish，客户端首次挂载仅编译并触发一次', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const onPublish = vi.fn();
    const composeCalls = vi.fn();
    const widget = defineComposite({
      namespace: 'preview',
      type: 'badge',
      schema: CompositeBaseSchema.extend({ namespace: literal('preview'), type: literal('badge') }),
      prepare: () => undefined,
      layout: (_, request) =>
        request.kind === 'contribution'
          ? { kind: 'contribution', contribution: { axis: request.axis, width: 10, height: 10 } }
          : { kind: 'layout', layout: { allocationBounds: { x: 0, y: 0, width: 10, height: 10 }, outputInput: null } },
      compose: (_, __, ctx) => {
        composeCalls();
        ctx.warn('badge-warn', 'emitted by composite', undefined, { onPublish });
        return { children: [{ type: 'node', position: [5, 5] }] };
      },
    });
    const widgetIr: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'preview', type: 'badge' }],
    };

    renderToStaticMarkup(<Layout ir={widgetIr} compile={{ composites: [widget] }} />);
    expect(composeCalls).not.toHaveBeenCalled();
    expect(onPublish).not.toHaveBeenCalled();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => {
        root.render(<Layout ir={widgetIr} compile={{ composites: [widget], onWarn: () => {} }} />);
      });
      expect(composeCalls).toHaveBeenCalledTimes(1);
      expect(onPublish).toHaveBeenCalledTimes(1);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
