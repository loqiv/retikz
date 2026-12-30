// @vitest-environment jsdom

import type {
  IRScene,
  IRStyleDefaults,
  EllipsePrimitive,
  PathPrimitive,
  RectPrimitive,
  ScenePrimitive,
  TextPrimitive,
} from '@retikz/core';
import { SceneSchema } from '@retikz/core';
import * as vanilla from '@retikz/vanilla';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Draw, StepLabel, Layout, Node, Scope, Step, Path } from '../../../src';
import { compileTestResult } from '../../helpers/compilation';
import { mountedMarkup } from '../../helpers/mounted-markup';
import { normalizeReactInput } from '../../helpers/normalize-input';

/** 递归展开 GroupPrimitive，把所有叶子 primitive 拍平 */
const flatten = (prims: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> => {
  const out: Array<ScenePrimitive> = [];

  for (const p of prims) {
    out.push(p);
    if (p.type === 'group') out.push(...flatten(p.children));
  }

  return out;
};

/** 读取 Layout 实际交给 Vanilla SceneRuntime 的归一化 IR，不执行待测输入的编译 */
const layoutIR = (defaults: IRStyleDefaults | undefined, children: ReactNode): IRScene => {
  let captured: IRScene | undefined;
  const originalNormalize = vanilla.normalizeScene;
  const normalizeSpy = vi.spyOn(vanilla, 'normalizeScene').mockImplementation(input => {
    const normalized = originalNormalize(input);
    captured = normalized.ir;
    return { ...normalized, ir: { version: 1, type: 'scene', children: [] } };
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    flushSync(() => root.render(<Layout theme={defaults === undefined ? undefined : { defaults }}>{children}</Layout>));
    if (captured === undefined) throw new Error('Layout did not normalize scene input');
    return captured;
  } finally {
    root.unmount();
    normalizeSpy.mockRestore();
  }
};

/** Layout 流水线编译后的全部叶子 primitive */
const layoutPrims = (defaults: IRStyleDefaults | undefined, children: ReactNode): Array<ScenePrimitive> =>
  flatten(compileTestResult(layoutIR(defaults, children)).scene.primitives);

const rectOf = (prims: Array<ScenePrimitive>): RectPrimitive | undefined =>
  prims.find((p): p is RectPrimitive => p.type === 'rect');

const ellipseOf = (prims: Array<ScenePrimitive>): EllipsePrimitive | undefined =>
  prims.find((p): p is EllipsePrimitive => p.type === 'ellipse');

const linePathOf = (prims: Array<ScenePrimitive>): PathPrimitive | undefined =>
  prims.find((p): p is PathPrimitive => p.type === 'path' && !p.commands.some(c => c.kind === 'close'));

const textWith = (prims: Array<ScenePrimitive>, content: string): TextPrimitive | undefined =>
  prims.find((p): p is TextPrimitive => p.type === 'text' && p.lines[0]?.text === content);

/** 两端点 + 一条 Draw，供 path / 边 label 级联测试复用 */
const twoNodesAndDraw = (drawProps: Record<string, unknown> = {}): ReactNode => (
  <>
    <Node id="a" position={[0, 0]}>
      a
    </Node>
    <Node id="b" position={[80, 0]}>
      b
    </Node>
    <Draw way={['a', 'b']} {...drawProps} />
  </>
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<Layout theme={{ defaults }}> 根默认样式与无隐式 Scope 契约', () => {
  it('不注入隐式根 Scope，直接写入 scene.theme.defaults 并保持 children 扁平结构', () => {
    const children = (
      <>
        <Node id="A" position={[0, 0]}>
          A
        </Node>
        <Node id="B" position={[80, 0]}>
          B
        </Node>
      </>
    );
    const ir = layoutIR({ node: { style: { fill: 'lightblue' } } }, children);
    const plain = normalizeReactInput(children);

    expect(ir.theme).toEqual({ defaults: { node: { style: { fill: 'lightblue' } } } });
    expect(ir.children).toEqual(plain.children);
    expect(ir.children.every(c => c.type !== 'scope')).toBe(true);

    // 验证 rootScope 已从 LayoutProps 彻底移除
    const invalidLayout = (
      // @ts-expect-error ADR-007: Layout 不再接受 rootScope 属性
      <Layout rootScope={{ defaults: { style: { stroke: 'red' } } }}>
        <Node position={[0, 0]} />
      </Layout>
    );
    expect(invalidLayout).toBeDefined();
  });

  it('宿主 CSS 与 theme.defaults 绘图覆盖独立', () => {
    const markup = mountedMarkup(
      <Layout style={{ backgroundColor: 'yellow' }} theme={{ defaults: { node: { style: { fill: 'red' } } } }}>
        <Node position={[0, 0]} />
      </Layout>,
    );

    expect(markup).toMatch(/background-color:\s*yellow/);
    expect(markup).toContain('fill="red"');
  });

  it('node / path / label 通道默认样式向下级联，主色仅进入 color 通道与 path 描边', () => {
    const nodePrims = layoutPrims(
      { node: { style: { fill: 'lightblue', stroke: 'none' } } },
      <Node id="A" position={[0, 0]}>
        A
      </Node>,
    );
    expect(rectOf(nodePrims)?.fill).toBe('lightblue');
    expect(rectOf(nodePrims)?.stroke).toBe('none');

    const pathPrims = layoutPrims({ path: { style: { strokeWidth: 5, lineCap: 'round' } } }, twoNodesAndDraw());
    expect(linePathOf(pathPrims)?.strokeWidth).toBe(5);
    expect(linePathOf(pathPrims)?.lineCap).toBe('round');

    const colorPrims = layoutPrims({ style: { color: 'blue' } }, twoNodesAndDraw());
    expect(linePathOf(colorPrims)?.stroke).toBe('blue');
    // Node.style.color 正交于 fill / stroke 默认通道，不覆写内置表面色与描边色
    expect(rectOf(colorPrims)?.fill).not.toBe('blue');

    const labelPrims = layoutPrims(
      { path: { label: { textColor: 'green' } } },
      <>
        <Node id="a" position={[0, 0]}>
          a
        </Node>
        <Node id="b" position={[80, 0]}>
          b
        </Node>
        <Path>
          <Step kind="move" to="a" />
          <Step kind="line" to="b">
            <StepLabel>e</StepLabel>
          </Step>
        </Path>
      </>,
    );
    expect(textWith(labelPrims, 'e')?.fill).toBe('green');
  });

  it('非法 theme.defaults.node.style.fill 仍由 SceneSchema 校验拒绝', () => {
    const badIr = layoutIR({ node: { style: { fill: 42 } } }, <Node id="A" position={[0, 0]} />);
    expect(SceneSchema.safeParse(badIr).success).toBe(false);

    const okIr = layoutIR({ node: { style: { fill: 'lightblue' } } }, <Node id="A" position={[0, 0]} />);
    expect(SceneSchema.safeParse(okIr).success).toBe(true);
  });

  it('内层 Scope 覆盖、元素显式属性优先，且 Scope reset 仅重置 Scope 链路并回落 theme.defaults', () => {
    const overridden = layoutPrims(
      { path: { style: { strokeWidth: 5 } } },
      <Scope defaults={{ path: { style: { strokeWidth: 2 } } }}>{twoNodesAndDraw()}</Scope>,
    );
    expect(linePathOf(overridden)?.strokeWidth).toBe(2);

    const explicitProp = layoutPrims(
      { node: { style: { stroke: 'none' } } },
      <Node id="A" position={[0, 0]} style={{ stroke: 'red' }}>
        A
      </Node>,
    );
    const shape = rectOf(explicitProp) ?? ellipseOf(explicitProp);
    expect(shape?.stroke).toBe('red');

    // theme.defaults.node.style.fill = '#aabbcc' -> outer Scope 改为 '#ff0000' -> inner Scope reset: true 回落到 '#aabbcc'
    const resetPrims = layoutPrims(
      { node: { style: { fill: '#aabbcc' } } },
      <Scope defaults={{ node: { style: { fill: '#ff0000' } } }}>
        <Scope defaults={{ reset: true }}>
          <Node id="A" position={[0, 0]}>
            A
          </Node>
        </Scope>
      </Scope>,
    );
    expect(rectOf(resetPrims)?.fill).toBe('#aabbcc');
  });

  it('与 Vanilla 直接编译同 theme.defaults 的 IRScene 产物逐字段一致', () => {
    const defaults: IRStyleDefaults = {
      node: { style: { fill: '#eef2ff', stroke: '#4f46e5' } },
      path: { style: { strokeWidth: 2.5 }, mark: { shape: 'circle', scale: 1.5 } },
    };
    const reactIr = layoutIR(
      defaults,
      <>
        <Node id="A" position={[0, 0]}>
          A
        </Node>
        <Node id="B" position={[100, 0]}>
          B
        </Node>
        <Draw way={['A', 'B']} />
      </>,
    );
    const vanillaScene = vanilla.compileToScene({
      type: 'scene',
      theme: { defaults },
      children: [
        { type: 'node', id: 'A', position: [0, 0], text: 'A' },
        { type: 'node', id: 'B', position: [100, 0], text: 'B' },
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: { id: 'A' } },
            { type: 'step', kind: 'line', to: { id: 'B' } },
          ],
        },
      ],
    });
    expect(compileTestResult(reactIr).scene).toEqual(vanillaScene.scene);
  });
});
