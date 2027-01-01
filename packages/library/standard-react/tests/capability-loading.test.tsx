import { convertReactToInputScene, Layout, Node } from '@retikz/react';
import { Axes, Grid, Legend, LegendItem, Surface } from '@retikz/standard-react/presentation';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { gridDefinition, gridProvider, LegendContentKind, legendProvider } from '@retikz/standard/presentation';
import { compileToScene, normalizeScene, renderToSvg } from '@retikz/vanilla';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

describe('Standard React 定义加载', () => {
  it('保持 JSX 组件通过其静态适配器进行自注册', () => {
    const children = (
      <>
        <Grid id="mesh" bounds={{ start: [0, 0], end: [20, 20] }} line={{ spacing: 10 }} />
        <Axes x={{ extent: 20, label: 'axisX' }} y={{ extent: 20 }} />
        <Ribbon id="flow" start={[0, 0]} end={[80, 20]} width={12} />
        <Surface id="contract" padding={8}>
          <Node position={[0, 0]} text="Body" />
        </Surface>
        <Legend kind={LegendContentKind.Items}>
          <LegendItem itemKey="node" sample={<Node position={[0, 0]} text="Sample" />} />
        </Legend>
      </>
    );
    const warnings: Array<string> = [];
    const compile = { onWarn: (warning: { code: string }) => warnings.push(warning.code) };
    // SSR 只输出空 SVG 宿主。另取同一 JSX 的编译结果，验证各组件均有实际内容。
    expect(
      renderToStaticMarkup(
        <Layout compile={compile} width={120} height={80}>
          {children}
        </Layout>,
      ),
    ).toContain('<svg');
    const svg = renderToSvg(compileToScene(convertReactToInputScene(children), { compile }).scene);
    expect(warnings).toEqual([]);
    for (const marker of ['data-retikz-id="mesh"', 'axisX', 'data-retikz-id="flow"', 'Body', 'Sample'])
      expect(svg).toContain(marker);
  });

  it('通过 Legend Vanilla 适配器转发嵌套的第 2 层功能加载', () => {
    const legend = (
      <Legend kind={LegendContentKind.Items}>
        <LegendItem itemKey="grid" sample={<Grid bounds={{ start: [0, 0], end: [20, 20] }} line={{ spacing: 10 }} />} />
      </Legend>
    );

    expect(() =>
      renderToStaticMarkup(
        <Layout width={120} height={80}>
          {legend}
        </Layout>,
      ),
    ).not.toThrow();
    expect(() =>
      renderToStaticMarkup(
        <Layout compile={{ composites: [gridDefinition] }} width={120} height={80}>
          {legend}
        </Layout>,
      ),
    ).not.toThrow();

    const input = convertReactToInputScene(legend);
    const normalized = normalizeScene(input);

    expect(normalized.contributions[0]).toEqual({
      roots: [legendProvider.key, gridProvider.key],
      providers: [
        legendProvider,
        expect.objectContaining({ key: { capability: 'composite', namespace: 'layout', type: 'track' } }),
        gridProvider,
      ],
    });
  });

  it('对相同显式定义对象进行去重，并拒绝同一键上的不同对象', () => {
    const grid = <Grid bounds={{ start: [0, 0], end: [20, 20] }} line={{ spacing: 10 }} />;
    expect(() =>
      compileToScene(convertReactToInputScene(grid), { compile: { composites: [gridDefinition] } }),
    ).not.toThrow();
    expect(() =>
      compileToScene(convertReactToInputScene(grid), { compile: { composites: [{ ...gridDefinition }] } }),
    ).toThrow(/definition conflict.*standard\.grid/i);
  });
});
