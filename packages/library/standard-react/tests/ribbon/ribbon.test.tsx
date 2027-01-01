// @vitest-environment jsdom
import { convertReactToInputScene, Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { RibbonProps } from '@retikz/standard-react/ribbon';
import { Circle } from '@retikz/standard-react/shape';
import { ribbon } from '@retikz/standard-vanilla/ribbon';
import type { RibbonOptions } from '@retikz/standard-vanilla/ribbon';
import { createRibbon, ribbonDefinition } from '@retikz/standard/ribbon';
import { compileToScene, normalizeScene, scene } from '@retikz/vanilla';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { assert, describe, expect, it, vi } from 'vitest';

const cases: Array<RibbonOptions> = [
  {
    id: 'segmented',
    start: { position: [290, 140], width: 24, cap: 'round' },
    via: [{ position: [420, 140], curve: 'line', width: 24 }],
    end: { position: [640, 260], curve: 's-curve', width: 12, direction: 'vertical' },
    label: {
      text: 'Flow',
      position: { segment: 0, offset: 0.05 },
      placement: 'outside',
      side: 'left',
      align: 'start',
    },
  },
  {
    id: 'sankey',
    start: { position: [0, 0], direction: 'vertical' },
    end: { position: [160, 200], direction: 'vertical' },
    width: 44,
    crossSection: 'section',
  },
  {
    id: 'chord',
    start: { position: [100, 0], width: 36, cap: { kind: 'arc', center: [0, 0] } },
    end: { position: [0, 100], width: 24, cap: { kind: 'arc', center: [0, 0] } },
    curve: 'chord',
  },
  {
    id: 'edges',
    key: 'flow-1',
    start: [0, 0],
    end: [100, 0],
    width: 20,
    curve: 'line',
    strokeSides: 'edges',
    style: { fill: '#fab123', stroke: '#234567', strokeWidth: 3 },
    rotate: 90,
    scale: 1.5,
  },
];

describe('RB-13 流带三端等价', () => {
  it.each(cases)('$id 的持久化 IR 和编译 Scene 一致', options => {
    const direct = { type: 'scene' as const, version: 1 as const, children: [createRibbon(options)] };
    const vanilla = scene([ribbon(options)]);
    const { key, ...props } = options;
    const react = convertReactToInputScene(<Ribbon key="react-only" itemKey={key} {...props} />);

    expect(normalizeScene(vanilla).ir).toStrictEqual(direct);
    expect(normalizeScene(react).ir).toStrictEqual(direct);
    const expected = compileToScene(direct, { compile: { composites: [ribbonDefinition] } }).scene;
    expect(compileToScene(vanilla).scene).toEqual(expected);
    expect(compileToScene(react).scene).toEqual(expected);
  });

  it('形状和流带同场收集时均保留 itemKey 并过滤多个水合事件', () => {
    const events = { onClick: vi.fn(), onPointerEnter: vi.fn() };
    const { ir } = normalizeScene(
      convertReactToInputScene(
        <>
          <Circle id="circle" itemKey="circle-key" center={[0, 0]} radius={5} {...events} />
          <Ribbon id="band" itemKey="band-key" start={[0, 0]} end={[20, 0]} width={4} {...events} />
        </>,
      ),
    );
    expect(ir.children).toMatchObject([{ key: 'circle-key' }, { key: 'band-key' }]);
    for (const child of ir.children) {
      expect(child).not.toHaveProperty('itemKey');
      expect(child).not.toHaveProperty('onClick');
      expect(child).not.toHaveProperty('onPointerEnter');
    }
  });

  it('事件留在 React 宿主，更新流带时替换点击处理器', async () => {
    const options = {
      id: 'flow',
      meta: { row: 7 },
      start: [10, 30],
      end: [150, 30],
      width: 20,
    } satisfies RibbonOptions;
    const first = vi.fn();
    const next = vi.fn();
    const band = (onClick: RibbonProps['onClick']) => <Ribbon {...options} itemKey="row-7" onClick={onClick} />;
    expect(normalizeScene(convertReactToInputScene(band(first))).ir.children).toStrictEqual([
      createRibbon({ ...options, key: 'row-7' }),
    ]);

    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      for (const handler of [first, next]) {
        await act(() =>
          root.render(
            <Layout renderer="svg" width={200} height={100}>
              {band(handler)}
            </Layout>,
          ),
        );
        const target = container.querySelector('[data-retikz-id="flow"] path');
        assert.isNotNull(target);
        await act(() => {
          target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(handler).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ id: 'flow', meta: options.meta, renderer: 'svg' }),
        );
      }
      expect(first).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledTimes(1);
    } finally {
      await act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
