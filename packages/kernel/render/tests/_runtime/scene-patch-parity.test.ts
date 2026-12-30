// @vitest-environment jsdom
import { createCanvas } from '@napi-rs/canvas';
import type { Canvas as NapiCanvas } from '@napi-rs/canvas';
import { CompositeBaseSchema, defineComposite } from '@retikz/core';
import type { CssColorValue, IRNode, IRPath, IRScene, IRScope } from '@retikz/core';
import { ReconcilerMode, SceneReconciler } from '@retikz/reconciler';
import type { CompileOptions, WeaveBatch } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boolean, literal } from 'zod';

import { createRenderTarget, RenderMode } from '../../src';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const installCanvasBacking = () => {
  const backings = new WeakMap<HTMLCanvasElement, NapiCanvas>();
  const backingOf = (element: HTMLCanvasElement): NapiCanvas => {
    const width = Math.max(1, element.width);
    const height = Math.max(1, element.height);
    const existing = backings.get(element);
    if (existing !== undefined && existing.width === width && existing.height === height) return existing;
    const backing = createCanvas(width, height);
    backings.set(element, backing);
    return backing;
  };

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const context = backingOf(this).getContext('2d');
    return new Proxy(context as unknown as CanvasRenderingContext2D, {
      get: (target, key) => {
        if (key === 'drawImage') {
          return (source: CanvasImageSource, ...arguments_: Array<unknown>) => {
            const resolved = source instanceof HTMLCanvasElement ? backingOf(source) : source;
            return Reflect.apply(Reflect.get(target, key) as (...values: Array<unknown>) => unknown, target, [
              resolved,
              ...arguments_,
            ]);
          };
        }

        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
      set: (target, key, value) => Reflect.set(target, key, value, target),
    });
  });

  return {
    readFrame: (element: HTMLCanvasElement) => ({
      width: element.width,
      height: element.height,
      pixels: Buffer.from(
        backingOf(element).getContext('2d').getImageData(0, 0, Math.max(1, element.width), Math.max(1, element.height))
          .data,
      ),
    }),
  };
};

const makeHost = (backend: RenderMode, mode: ReconcilerMode, options: CompileOptions) => {
  const host =
    backend === RenderMode.Svg
      ? document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      : document.createElement('canvas');
  const target = createRenderTarget(
    backend === RenderMode.Svg
      ? {
          backend: RenderMode.Svg,
          host: host as SVGSVGElement,
          options: { idPrefix: 'parity' },
          configuration: () => ({}),
        }
      : {
          backend: RenderMode.Canvas,
          host: host as HTMLCanvasElement,
          options: { devicePixelRatio: 1 },
          configuration: () => ({}),
        },
  );
  const session = new SceneReconciler(options, { mode, target: target.target });
  return { host, target, session };
};

/** 用独立完整模式编译最终 IR；不从增量会话的 Scene 或 patch 构造期望画面 */
const checkParity = (
  backend: RenderMode,
  before: IRScene,
  after: IRScene,
  edit: (session: SceneReconciler) => WeaveBatch,
  options: CompileOptions = {},
) => {
  const canvasBacking = backend === RenderMode.Canvas ? installCanvasBacking() : undefined;
  const incremental = makeHost(backend, ReconcilerMode.Incremental, options);
  const full = makeHost(backend, ReconcilerMode.Full, options);
  try {
    expect(incremental.session.mount(before).compilation.diagnostics).toEqual([]);
    const previousSvg = backend === RenderMode.Svg ? incremental.host.cloneNode(true) : undefined;
    const previousCanvas =
      canvasBacking === undefined ? undefined : canvasBacking.readFrame(incremental.host as HTMLCanvasElement);

    expect(incremental.session.update(edit(incremental.session)).compilation.diagnostics).toEqual([]);
    expect(full.session.mount(after).compilation.diagnostics).toEqual([]);
    expect(incremental.target.read().snapshot.scene).toEqual(full.target.read().snapshot.scene);

    if (backend === RenderMode.Svg) {
      expect(previousSvg!.isEqualNode(full.host)).toBe(false);
      expect(incremental.host.isEqualNode(full.host)).toBe(true);
    } else {
      const actual = canvasBacking!.readFrame(incremental.host as HTMLCanvasElement);
      const expected = canvasBacking!.readFrame(full.host as HTMLCanvasElement);
      const changed =
        previousCanvas!.width !== expected.width ||
        previousCanvas!.height !== expected.height ||
        !previousCanvas!.pixels.equals(expected.pixels);
      expect(changed).toBe(true);
      expect([actual.width, actual.height]).toEqual([expected.width, expected.height]);
      expect(actual.pixels.equals(expected.pixels)).toBe(true);
    }
  } finally {
    incremental.session.dispose();
    full.session.dispose();
  }
};
const scene = (children: IRScene['children']): IRScene => ({
  type: 'scene',
  version: 1,
  viewBox: { x: -40, y: -40, width: 200, height: 100 },
  children,
});
const other: IRNode = { type: 'node', id: 'other', position: [80, 0] };

describe.each([RenderMode.Svg, RenderMode.Canvas] as const)('跨后端增量补丁等价性（%s）', backend => {
  it('自动视窗下移动端点并修改路径描边，与独立布局和渲染输出一致', () => {
    const point = (x: number): IRNode => ({ type: 'node', id: 'a', position: [x, 0] });
    const line = (stroke: CssColorValue): IRPath => ({
      type: 'path',
      id: 'edge',
      style: { stroke },
      children: [
        { type: 'step', kind: 'move', to: { id: 'a' } },
        { type: 'step', kind: 'line', to: { id: 'other' } },
      ],
    });
    const drawing = (x: number, stroke: CssColorValue): IRScene => ({
      type: 'scene',
      version: 1,
      children: [point(x), other, line(stroke)],
    });
    checkParity(backend, drawing(0, 'red'), drawing(-30, 'blue'), session => {
      const scopeId = session.getScopeId();
      return {
        patched: [
          { kind: 'update', target: { kind: 'id', scopeId, id: 'a' }, input: point(-30) },
          { kind: 'update', target: { kind: 'id', scopeId, id: 'edge' }, input: line('blue') },
        ],
      };
    });
  });

  it.each(['插入', '删除'] as const)('Scope 子树%s后兄弟和绘制顺序与独立首帧一致', action => {
    const child = {
      type: 'scope',
      id: 'group',
      children: [{ type: 'node', id: 'leaf', style: { fill: 'tomato' } }],
    } satisfies IRScope;
    const without = scene([other]);
    const withGroup = scene([child, other]);
    if (action === '插入') {
      checkParity(backend, without, withGroup, session => ({
        patched: [{ kind: 'insert', parentId: session.getScopeId(), index: 0, elements: [child] }],
      }));
    } else {
      checkParity(backend, withGroup, without, session => ({
        patched: [{ kind: 'remove', target: { kind: 'scope', scopeId: session.getScopeId([0]) } }],
      }));
    }
  });

  it.each(['继承样式', '父组平移'] as const)('嵌套 Scope %s 与独立首帧一致', kind => {
    const props = (edited: boolean) => ({
      type: 'scope' as const,
      id: 'outer',
      defaults: { node: { style: { fill: (edited && kind === '继承样式' ? 'blue' : 'red') as CssColorValue } } },
      transforms: [{ kind: 'translate' as const, x: edited && kind === '父组平移' ? 12 : 0, y: 0 }],
    });
    const drawing = (edited: boolean) =>
      scene([
        {
          ...props(edited),
          children: [{ type: 'scope', id: 'nested', children: [{ type: 'node', id: 'a' }, other] }],
        },
      ]);
    checkParity(backend, drawing(false), drawing(true), session => ({
      patched: [{ kind: 'update', target: { kind: 'scope', scopeId: session.getScopeId([0]) }, input: props(true) }],
    }));
  });

  it.each(['换形状', '加标签', '删标签', '改文字', '改渐变'] as const)('节点%s后真实输出与独立首帧一致', kind => {
    const input = (edited: boolean): IRNode => ({
      type: 'node',
      id: 'a',
      shape: edited && kind === '换形状' ? 'ellipse' : 'rectangle',
      text: kind === '改文字' ? (edited ? 'BB' : 'AA') : undefined,
      label:
        (kind === '加标签' && edited) || (kind === '删标签' && !edited) ? [{ text: 'L', position: 'top' }] : undefined,
      style: {
        fill:
          kind === '改渐变'
            ? {
                kind: 'linearGradient',
                angle: 45,
                stops: [
                  { offset: 0, color: edited ? 'blue' : 'red' },
                  { offset: 1, color: 'black' },
                ],
              }
            : 'red',
      },
    });
    checkParity(
      backend,
      scene([input(false), other]),
      scene([input(true), other]),
      session => ({
        patched: [
          { kind: 'update', target: { kind: 'id', scopeId: session.getScopeId(), id: 'a' }, input: input(true) },
        ],
      }),
      {
        measureText: (text, font) => ({
          width: text.length * font.size,
          height: font.size,
          ascent: font.size,
          descent: 0,
        }),
      },
    );
  });

  it('Composite 局部替换并重排的增量输出等价于完整声明的首帧', () => {
    const positions: Record<string, [number, number]> = { a: [0, 0], b: [6, 0], c: [12, 0] };
    const cell = (key: string, color: CssColorValue): IRNode => ({
      type: 'node',
      id: key,
      key,
      position: positions[key],
      style: { fill: color },
    });
    const component = defineComposite({
      namespace: 'parity',
      type: 'cells',
      schema: CompositeBaseSchema.extend({ namespace: literal('parity'), type: literal('cells'), edited: boolean() }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: ({ edited }, _layout, ctx) => {
        if (edited && ctx.canPatch)
          return {
            patches: [
              { kind: 'replace', target: 'c', content: cell('c', 'blue') },
              { kind: 'move', from: { target: 'c' }, to: { target: 'a', position: 'before' } },
            ],
          };
        return {
          children: Array.from(edited ? 'cab' : 'abc', key => cell(key, edited && key === 'c' ? 'blue' : 'red')),
        };
      },
    });
    const input = (edited: boolean) => ({ namespace: 'parity', type: 'cells', edited });
    checkParity(
      backend,
      scene([input(false), other]),
      scene([input(true), other]),
      session => ({
        patched: [
          { kind: 'update', target: { kind: 'child', scopeId: session.getScopeId(), index: 0 }, input: input(true) },
        ],
      }),
      { composites: [component] },
    );
  });

  it('兄弟 Scope 与其子节点修改 zIndex 后真实输出与独立首帧一致', () => {
    const build = (scopeA: number, nodeA1: number): IRScene => ({
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'scope',
          transforms: [{ kind: 'translate', x: -6, y: -4 }],
          zIndex: scopeA,
          children: [
            { type: 'node', id: 'a1', text: 'A1', position: [0, 0], zIndex: nodeA1, style: { fill: 'tomato' } },
            { type: 'node', id: 'a2', text: 'A2', position: [10, 0], zIndex: 0, style: { fill: 'gold' } },
          ],
        },
        {
          type: 'scope',
          transforms: [{ kind: 'translate', x: 6, y: 6 }],
          zIndex: 0,
          children: [
            { type: 'node', id: 'b1', text: 'B1', position: [0, 0], zIndex: 0, style: { fill: 'dodgerblue' } },
            { type: 'node', id: 'b2', text: 'B2', position: [10, 0], zIndex: 0, style: { fill: 'mediumseagreen' } },
          ],
        },
      ],
    });

    checkParity(backend, build(1, 0), build(-2, 0), session => ({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: session.getScopeId(), index: 0 },
          input: { type: 'scope', transforms: [{ kind: 'translate', x: -6, y: -4 }], zIndex: -2 },
        },
      ],
    }));

    checkParity(backend, build(1, 0), build(1, 2), session => ({
      patched: [
        {
          kind: 'update',
          target: { kind: 'child', scopeId: session.getScopeId([0]), index: 0 },
          input: { type: 'node', id: 'a1', text: 'A1', position: [0, 0], zIndex: 2, style: { fill: 'tomato' } },
        },
      ],
    }));
  });
});
