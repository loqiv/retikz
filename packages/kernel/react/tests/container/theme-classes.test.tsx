// @vitest-environment jsdom
import type { IRScene, IRTheme } from '@retikz/core';
import { CssColorSchema, defineComposite, SceneSchema } from '@retikz/core';
import type { CompileResult } from '@retikz/reconciler';
import { compileToScene, node, normalizeScene, path, scene, SceneRuntime, scope } from '@retikz/vanilla';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react-dom/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { literal, strictObject } from 'zod';

import { convertReactToInputScene, Draw, Layout, Node, Path, Scope, Step, ThemeProvider } from '../../src';
import { emptyFixtureLayout } from '../helpers/layout-fixture';
import { mountedMarkup } from '../helpers/mounted-markup';

const card = defineComposite({
  namespace: 'test',
  type: 'card',
  schema: strictObject({ namespace: literal('test'), type: literal('card') }),
  defaultsSchema: strictObject({ fill: CssColorSchema.optional(), stroke: CssColorSchema.optional() }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (_source, _layout, context) => ({
    children: [{ type: 'node', style: context.compositeDefaults[0] }],
  }),
});

const providers = (children: ReactNode) => (
  <ThemeProvider
    theme={{
      classes: {
        zone: { node: { style: { strokeWidth: 3 } } },
        service: { node: { style: { fill: '#abcdef' } }, 'test:card': { fill: '#ff0000' } },
      },
    }}
  >
    <ThemeProvider
      theme={{
        classes: {
          service: { node: { style: { stroke: '#112233' } }, 'test:card': { stroke: '#111111' } },
        },
      }}
    >
      {children}
    </ThemeProvider>
  </ThemeProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Layout 与图元的类名边界', () => {
  it('嵌套主题与 JSX、Vanilla 简写、JSON IR 产生相同 IR 和 Scene，只有 SVG 宿主带 CSS 类', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const theme: IRTheme = {
      classes: {
        zone: { node: { style: { strokeWidth: 3 } } },
        service: { node: { style: { fill: '#abcdef', stroke: '#112233' } }, 'test:card': { stroke: '#111111' } },
        edge: { path: { style: { stroke: '#445566' } } },
      },
    };
    const ir = SceneSchema.parse({
      type: 'scene',
      version: 1,
      theme,
      children: [
        {
          type: 'scope',
          class: 'zone',
          position: [5, 5],
          children: [
            { type: 'node', class: ['service', 'constructor'], position: [10, 5] },
            {
              type: 'path',
              class: 'edge',
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [20, 0] },
              ],
            },
            {
              type: 'path',
              class: ['edge', 'toString'],
              children: [
                { type: 'step', kind: 'move', to: [0, 10] },
                { type: 'step', kind: 'line', to: [20, 10] },
              ],
            },
          ],
        },
      ],
    });
    const input = scene({
      theme,
      children: [
        scope({ class: 'zone', position: [5, 5] }, [
          node({ class: ['service', 'constructor'], position: [10, 5] }),
          path({
            class: 'edge',
            way: [
              [0, 0],
              [20, 0],
            ],
          }),
          path({
            class: ['edge', 'toString'],
            way: [
              [0, 10],
              [20, 10],
            ],
          }),
        ]),
      ],
    });
    const compile = { composites: [card] };
    const expected = compileToScene(ir, { compile }).scene;
    expect(normalizeScene(input).ir).toStrictEqual(ir);
    expect(compileToScene(input, { compile }).scene).toStrictEqual(expected);

    const container = document.createElement('div');
    const root = createRoot(container);
    const replace = vi.spyOn(SceneRuntime.prototype, 'replace');
    const publish = vi.fn<(result: CompileResult) => void>();
    try {
      await act(() => root.render(providers(<Layout compile={compile}>{null}</Layout>)));
      await act(() =>
        root.render(
          providers(
            <Layout
              className="host-svg"
              compile={compile}
              theme={{ classes: { edge: { path: { style: { stroke: '#445566' } } } } }}
              onCompileResult={publish}
            >
              <Scope className="zone" position={[5, 5]}>
                <Node className={['service', 'constructor']} position={[10, 5]} />
                <Path className="edge">
                  <Step to={[0, 0]} />
                  <Step to={[20, 0]} />
                </Path>
                <Draw
                  className={['edge', 'toString']}
                  way={[
                    [0, 10],
                    [20, 10],
                  ]}
                />
              </Scope>
            </Layout>,
          ),
        ),
      );
      expect(replace.mock.lastCall?.[0]).toStrictEqual(ir);
      expect(publish.mock.lastCall?.[0].scene).toStrictEqual(expected);
      const svg = container.querySelector('svg');
      expect(svg?.getAttribute('class')).toBe('host-svg');
      expect(svg?.querySelector('rect')?.getAttribute('fill')).toBe('#abcdef');
      expect(svg?.querySelectorAll('path[stroke="#445566"]')).toHaveLength(2);
      expect(svg?.querySelector('[class]')).toBeNull();
    } finally {
      await act(() => root.unmount());
    }
  });

  it('增量更新只改类名时刷新作用域、节点与路径，非法更新保留旧帧，根主题变化走替换', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const update = vi.spyOn(SceneRuntime.prototype, 'update');
    const replace = vi.spyOn(SceneRuntime.prototype, 'replace');
    const publish = vi.fn<(result: CompileResult) => void>();
    const diagnostic = vi.fn();
    const theme: IRTheme = {
      classes: {
        zone: { node: { style: { fill: '#123456' } } },
        edge: { path: { style: { stroke: '#654321' } } },
      },
    };
    const render = (children: ReactNode, currentTheme = theme) =>
      act(() =>
        root.render(
          <Layout
            theme={currentTheme}
            reconciler={{ mode: 'incremental' }}
            onCompileResult={publish}
            onDiagnostic={diagnostic}
          >
            {children}
          </Layout>,
        ),
      );
    const drawing = (name: string) => (
      <Scope className="zone">
        <Node className={name} />
        <Draw
          className="edge"
          way={[
            [0, 0],
            [10, 0],
          ]}
        />
      </Scope>
    );
    try {
      await render(
        <Scope>
          <Node className="before" />
          <Draw
            way={[
              [0, 0],
              [10, 0],
            ]}
          />
        </Scope>,
      );
      const committed = container.innerHTML;
      await render(drawing('a b'));
      expect(diagnostic).toHaveBeenCalledWith(
        expect.objectContaining({
          phase: 'publish',
          cause: expect.objectContaining({
            code: 'CORE_CONTRACT_ERROR',
            details: expect.objectContaining({ fieldPath: ['children', 0, 'children', 0, 'class'] }),
            message: expect.stringContaining('["a", "b"]'),
          }),
        }),
      );
      expect(container.innerHTML).toBe(committed);
      expect(publish).toHaveBeenCalledOnce();

      await render(drawing('after'));
      expect(update.mock.lastCall?.[0].patched).toMatchObject([
        { kind: 'update', input: { class: 'zone' } },
        { kind: 'update', input: { class: 'after' } },
        { kind: 'update', input: { class: 'edge' } },
      ]);
      expect(replace).not.toHaveBeenCalled();
      const input = { ...convertReactToInputScene(drawing('after')), theme };
      expect(publish.mock.lastCall?.[0].scene).toEqual(compileToScene(input).scene);
      expect(container.innerHTML).toContain('#123456');
      expect(container.innerHTML).toContain('#654321');

      await render(drawing('after'), { classes: { zone: { node: { style: { fill: '#abcdef' } } } } });
      expect(replace).toHaveBeenCalledOnce();
      expect(container.innerHTML).toContain('#abcdef');
    } finally {
      await act(() => root.unmount());
    }
  });

  it('直接 IR 在 Provider 之后、Layout 之前合并类，复合键整对象替换并保留其他 Core 字段', () => {
    const ir: IRScene = {
      type: 'scene',
      version: 1,
      theme: { classes: { service: { node: { style: { fill: '#123456' } }, 'test:card': { fill: '#654321' } } } },
      children: [
        { type: 'node', class: ['zone', 'service'] },
        { namespace: 'test', type: 'card', class: 'service' },
      ],
    };
    const markup = mountedMarkup(
      providers(
        <Layout
          ir={ir}
          compile={{ composites: [card] }}
          theme={{ classes: { service: { 'test:card': { stroke: '#776655' } } } }}
        />,
      ),
    );
    expect(markup).toContain('fill="#123456"');
    expect(markup).toContain('stroke="#112233"');
    expect(markup).toContain('stroke-width="3"');
    expect(markup).toContain('stroke="#776655"');
    expect(markup).not.toContain('#654321');
  });

  it('未给出类名时省略 class，显式空数组原样保留', () => {
    const input = convertReactToInputScene(
      <Scope>
        <Node />
        <Path kind="custom" />
        <Draw
          way={[
            [0, 0],
            [10, 0],
          ]}
        />
        <Node className={[]} />
      </Scope>,
    );
    expect(input.children).toStrictEqual([
      {
        type: 'scope',
        children: [
          { type: 'node' },
          { type: 'path', kind: 'custom' },
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [10, 0] },
            ],
          },
          { type: 'node', class: [] },
        ],
      },
    ]);
  });
});

describe('类名诊断', () => {
  it.each(['', '  ', 'a b', 'a.b', '$a', '__proto__'])('外层 Provider 和直接 IR 保留非法字典键 %j 的路径', name => {
    const theme = { classes: { [name]: {} } };
    const override = { classes: { valid: {} } };
    const expected = expect.objectContaining({
      code: 'CORE_CONTRACT_ERROR',
      details: expect.objectContaining({ fieldPath: ['theme', 'classes', name] }),
      ...(/\s/.test(name) ? { message: expect.stringContaining('["a", "b"]') } : {}),
    });
    expect(() =>
      renderToStaticMarkup(
        <ThemeProvider theme={theme}>
          <ThemeProvider theme={override}>
            <Layout>{null}</Layout>
          </ThemeProvider>
        </ThemeProvider>,
      ),
    ).toThrow(expected);
    expect(() =>
      renderToStaticMarkup(<Layout ir={{ type: 'scene', version: 1, theme, children: [] }} theme={override} />),
    ).toThrow(expected);
    expect(() =>
      renderToStaticMarkup(<Layout ir={{ type: 'scene', version: 1, theme: override, children: [] }} theme={theme} />),
    ).toThrow(expected);
  });

  it('JSX 与直接 IR 在编译时定位原始 class 字段与数组下标', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const theme = { classes: { ok: {} } };
    const root = createRoot(document.createElement('div'));
    const diagnostic = vi.fn();
    const render = (ir: IRScene) => act(() => root.render(<Layout ir={ir} theme={theme} onDiagnostic={diagnostic} />));
    try {
      await render({ type: 'scene', version: 1, children: [] });
      for (const value of ['a b', ['ok', 'a b'], '__proto__', '', '  ', 'a.b', '$a']) {
        const fieldPath = ['children', 0, 'children', 1, 'class'];
        if (Array.isArray(value)) fieldPath.push(1);
        const expected = expect.objectContaining({
          code: 'CORE_CONTRACT_ERROR',
          details: expect.objectContaining({ fieldPath }),
          ...(Array.isArray(value) || /\s/.test(value) ? { message: expect.stringContaining('["a", "b"]') } : {}),
        });
        const children = (
          <Scope>
            <Node />
            <Node className={value} />
          </Scope>
        );
        expect(() => compileToScene(convertReactToInputScene(children))).toThrow(expected);

        diagnostic.mockClear();
        await render({
          type: 'scene',
          version: 1,
          children: [{ type: 'scope', children: [{ type: 'node' }, { type: 'node', class: value }] }],
        });
        expect(diagnostic).toHaveBeenCalledWith(expect.objectContaining({ cause: expected }));
      }
    } finally {
      await act(() => root.unmount());
    }
  });

  it('图元组件仅暴露 className，编译期禁止双入口 class 属性', () => {
    const check = () => (
      <>
        {/* @ts-expect-error Node 仅接受 className，不接受 class */}
        <Node class="a" />
        {/* @ts-expect-error Path 仅接受 className，不接受 class */}
        <Path class="a" />
        <Draw
          // @ts-expect-error Draw 仅接受 className，不接受 class
          class="a"
          way={[
            [0, 0],
            [10, 0],
          ]}
        />
        {/* @ts-expect-error Scope 仅接受 className，不接受 class */}
        <Scope class="a" />
      </>
    );
    expect(typeof check).toBe('function');
  });
});
