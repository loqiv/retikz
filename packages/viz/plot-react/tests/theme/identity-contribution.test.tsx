import type { ExternalDatasets } from '@retikz/data';
import type { IRPlot } from '@retikz/plot';
import { definePlotTheme } from '@retikz/plot';
import type * as RetikzReact from '@retikz/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const capturedLayouts = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock('@retikz/react', async importOriginal => {
  const actual = await importOriginal<typeof RetikzReact>();
  return {
    ...actual,
    Layout: (props: Record<string, unknown>) => {
      capturedLayouts.push(props);
      return null;
    },
  };
});

import { Plot, PlotThemeProvider } from '../../src';

const spec: IRPlot = {
  namespace: 'plot',
  type: 'plot',
  data: { reference: 'sales' },
  scales: [
    { type: 'linear', name: 'x' },
    { type: 'linear', name: 'y' },
  ],
  coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
  marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
};

const data: ExternalDatasets = { sales: [{ x: 0, y: 1 }] };

const plotTheme = definePlotTheme({
  name: 'brand',
  resolve: () => ({}),
});

describe('Plot React InputEmbed 路由', () => {
  it('独立的 Plot 将 InputEmbed 传递到 Layout，而不解析 Core 复合组件', () => {
    capturedLayouts.length = 0;

    renderToStaticMarkup(
      <Plot spec={spec} datasets={data} themeDefinitions={[]} definitions={{ plotThemeDefinitions: [plotTheme] }} />,
    );

    const layout = capturedLayouts.at(-1);

    expect(layout?.compile).toEqual({ themeDefinitions: [] });
    expect(layout).not.toHaveProperty('ir');
    expect(layout).not.toHaveProperty('composites');
    expect(Reflect.has(Plot, 'inputEmbedAdapter')).toBe(true);
    expect((layout!.children as { type?: { inputEmbedAdapter?: unknown } }).type?.inputEmbedAdapter).toBe(
      Plot.inputEmbedAdapter,
    );
  });

  it('在 InputEmbed props 上按祖先、嵌套环境和局部的顺序保留 Plot 样式定义', () => {
    capturedLayouts.length = 0;
    const nested = definePlotTheme({ name: 'nested', resolve: () => ({}) });
    const local = definePlotTheme({ name: 'local', resolve: () => ({}) });

    renderToStaticMarkup(
      <PlotThemeProvider plotThemeDefinitions={[plotTheme]}>
        <PlotThemeProvider plotThemeDefinitions={[nested]}>
          <Plot spec={spec} datasets={data} definitions={{ plotThemeDefinitions: [local] }} />
        </PlotThemeProvider>
      </PlotThemeProvider>,
    );

    const layout = capturedLayouts.at(-1);

    expect(
      (layout!.children as { props?: { lowerOptions?: { definitions?: { plotThemeDefinitions?: unknown } } } }).props
        ?.lowerOptions?.definitions?.plotThemeDefinitions,
    ).toEqual([plotTheme, nested, local]);
  });

  it('显式空主题上下文与未提供上下文不同', () => {
    const empty = [] as const;
    renderToStaticMarkup(
      <PlotThemeProvider plotThemeDefinitions={empty}>
        <Plot spec={spec} datasets={data} />
      </PlotThemeProvider>,
    );
    const child = capturedLayouts.at(-1)?.children as {
      props: { lowerOptions: { definitions?: { plotThemeDefinitions?: unknown } } };
    };
    expect(child.props.lowerOptions.definitions?.plotThemeDefinitions).toBe(empty);
  });

  it('保留 InputEmbed 上的 React 面板标识和编写 props', () => {
    capturedLayouts.length = 0;

    const namedSpec: IRPlot = { ...spec, id: 'sales' };
    renderToStaticMarkup(<Plot spec={namedSpec} datasets={data} position={[24, 12]} />);

    const child = capturedLayouts.at(-1)?.children as { props?: Record<string, unknown> };

    expect(child.props).toMatchObject({ spec: namedSpec, datasets: data, panel: { position: [24, 12] } });
    expect(child.props).not.toHaveProperty('composites');
  });
});
