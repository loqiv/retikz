import type { IRNode, IRPath, IRScope, ScenePrimitive } from '@retikz/core';
import { getDefaultCoreThemeTokens, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { PlotsLoweringOptions } from '../../src/pipeline';
import { createPlotCompositeDefinitions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const ROWS = [
  { x: 0, y: 1, city: 'A', value: 0 },
  { x: 1, y: 2, city: 'B', value: 50 },
  { x: 2, y: 3, city: 'C', value: 100 },
];

const expandOf = (spec: IRPlot, extra: PlotsLoweringOptions = {}): IRScope =>
  lowerPlotCandidate(spec, { d: ROWS }, { layout: { width: 480, height: 300 }, textMeasurer: measureLabel, ...extra })
    .child as IRScope;

const baseSpec = (override: Partial<IRPlot> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      { type: 'ordinal', name: 'color' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: { color: { field: 'city', scale: 'color' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
      },
    ],
    ...override,
  });

const scopesOf = (root: IRScope): Array<IRScope> => {
  const out: Array<IRScope> = [];

  const visit = (scope: IRScope): void => {
    for (const child of scope.children) {
      if (child.type !== 'scope') continue;
      out.push(child as IRScope);
      visit(child as IRScope);
    }
  };

  visit(root);

  return out;
};

const nodesOf = (root: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];

  const visit = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const item = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (item.type === 'node') out.push(child as IRNode);
      if (item.type === 'scope' && item.children) visit(item.children);
    }
  };

  visit(root.children);

  return out;
};

const pathsOf = (root: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];

  const visit = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const item = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (item.type === 'path') out.push(child as IRPath);
      if (item.type === 'scope' && item.children) visit(item.children);
    }
  };

  visit(root.children);

  return out;
};

const flattenPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'group' ? [primitive, ...flattenPrimitives(primitive.children)] : [primitive],
  );

const primitiveFillsOf = (primitives: ReadonlyArray<unknown>): Array<unknown> =>
  primitives.flatMap(primitive => {
    if (primitive === null || typeof primitive !== 'object') return [];

    const item = primitive as { fill?: unknown; type?: string; children?: ReadonlyArray<unknown> };

    return [
      ...(Object.hasOwn(item, 'fill') ? [item.fill] : []),
      ...(item.type === 'group' && item.children !== undefined ? primitiveFillsOf(item.children) : []),
    ];
  });

describe('Plot 主题默认值下沉', () => {
  it('背景在绘图内容之前发出有效绘图区域', () => {
    const root = expandOf(
      baseSpec({
        id: 'background-plot',
        guides: [
          { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' }, title: 'x' },
          { type: 'axis', dimension: 'y', placement: { kind: 'side', side: 'left' }, title: 'y' },
        ],
        defaultPlot: { plotArea: { fill: '#f8fafc' } },
      }),
    );
    const content = root.children[0] as IRScope;
    const background = content.children[0] as IRNode;
    const plotAreaCarrier = root.children[1] as IRNode;

    expect(background).toMatchObject({ type: 'node', style: { fill: '#f8fafc' } });
    expect(background.position).toEqual(plotAreaCarrier.position);
    expect(background.layout?.minimumSize).toEqual(plotAreaCarrier.layout?.minimumSize);
  });

  it('在标记上方和轴下方绘制绘图区域边框，但不填充', () => {
    const root = expandOf(
      baseSpec({
        id: 'border-plot',
        guides: [
          { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' } },
          { type: 'axis', dimension: 'y', placement: { kind: 'side', side: 'left' } },
        ],
        defaultPlot: { plotArea: { border: { stroke: '#334155', strokeWidth: 1.5, opacity: 0.8 } } },
      }),
    );
    const content = root.children[0] as IRScope;
    const borderIndex = content.children.findIndex(
      child => child.type === 'node' && (child as IRNode).style?.stroke === '#334155',
    );
    const border = content.children[borderIndex] as IRNode;
    const carrier = root.children[1] as IRNode;

    expect(borderIndex).toBeGreaterThan(0);
    expect(borderIndex).toBeLessThan(content.children.length - 1);
    expect(border).toMatchObject({
      shape: 'rectangle',
      style: { fill: 'none', stroke: '#334155', strokeWidth: 1.5, opacity: 0.8 },
    });
    expect(border.position).toEqual(carrier.position);
    expect(border.layout?.minimumSize).toEqual(carrier.layout?.minimumSize);
  });

  it('极坐标背景使用坐标圆而不是绘图矩形', () => {
    const root = expandOf(
      baseSpec({
        coordinate: { type: 'polar2D', x: 'x', y: 'y' },
        defaultPlot: { plotArea: { fill: '#f8fafc' } },
      }),
    );

    expect(root.children[0]).toMatchObject({
      type: 'node',
      shape: 'circle',
      position: [240, 150],
      style: { fill: '#f8fafc' },
      layout: { minimumSize: 300 },
    });
  });

  it('极坐标绘图区域边界遵循坐标圆', () => {
    const root = expandOf(
      baseSpec({
        coordinate: { type: 'polar2D', x: 'x', y: 'y' },
        defaultPlot: { plotArea: { border: {} } },
      }),
    );

    expect(nodesOf(root)).toContainEqual(
      expect.objectContaining({
        shape: 'circle',
        position: [240, 150],
        style: expect.objectContaining({ fill: 'none', stroke: 'currentColor', strokeWidth: 1 }),
        layout: expect.objectContaining({ minimumSize: 300 }),
      }),
    );
  });

  it.each([
    ['cartesian1D', { type: 'cartesian1D', x: 'x' }, { type: 'point', encodings: { position: { x: { field: 'x' } } } }],
    ['polar1D', { type: 'polar1D', x: 'x' }, { type: 'point', encodings: { position: { x: { field: 'x' } } } }],
  ] as const)('%s 不发出绘图区域', (_name, coordinate, mark) => {
    const fill = '#f8fafc';
    const root = expandOf(baseSpec({ coordinate, marks: [mark], defaultPlot: { plotArea: { fill, border: {} } } }));

    expect(nodesOf(root).some(node => node.style?.fill === fill)).toBe(false);
    expect(nodesOf(root).some(node => node.style?.stroke === 'currentColor')).toBe(false);
    expect(nodesOf(root).some(node => node.id?.endsWith('.plotArea'))).toBe(false);
  });

  it('Scene 有效主题到达 Plot 调色板默认值', () => {
    const darkScene = compileTestResult(
      {
        version: 1,
        type: 'scene',
        theme: { mode: ThemeMode.Dark },
        children: [baseSpec({ id: 'scene-dark-theme-plot' })],
      },
      { composites: createPlotCompositeDefinitions({ d: ROWS }, { layout: { width: 480, height: 300 } }) },
    ).scene;
    const lightScene = compileTestResult(
      {
        version: 1,
        type: 'scene',
        theme: { mode: ThemeMode.Light },
        children: [baseSpec({ id: 'scene-light-theme-plot' })],
      },
      { composites: createPlotCompositeDefinitions({ d: ROWS }, { layout: { width: 480, height: 300 } }) },
    ).scene;

    expect(primitiveFillsOf(darkScene.primitives)).toContain(
      getDefaultCoreThemeTokens(ThemeMode.Dark).palette.categorical[0],
    );
    expect(primitiveFillsOf(lightScene.primitives)).toContain(
      getDefaultCoreThemeTokens(ThemeMode.Light).palette.categorical[0],
    );
  });

  it('分面面板独立接收绘图区域默认值', () => {
    const root = expandOf(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'facet-background',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        view: {
          defaultView: 'root',
          arrangements: [
            {
              kind: 'facet',
              id: 'city',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              view: 'root',
              column: { field: 'city', order: ['A', 'B', 'C'] },
            },
          ],
          spacing: { panelGap: 24 },
          policy: { axis: { x: 'local', y: 'local' }, grid: { x: 'local', y: 'local' } },
        },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          { type: 'axis', dimension: 'x', placement: { kind: 'side', side: 'bottom' }, grid: true },
          { type: 'axis', dimension: 'y', placement: { kind: 'side', side: 'left' }, grid: true },
        ],
        defaultPlot: { plotArea: { fill: '#e2e8f0', border: { stroke: '#334155' } } },
      }),
    );
    const content = root.children[0] as IRScope;
    const panels = scopesOf(content).filter(scope => scope.meta?.layer === 'facetPanel');

    expect(panels).toHaveLength(3);
    expect(panels.every(panel => (panel.children[0] as IRNode).style?.fill === '#e2e8f0')).toBe(true);
    expect(
      panels.every(panel =>
        panel.children.some(child => child.type === 'node' && (child as IRNode).style?.stroke === '#334155'),
      ),
    ).toBe(true);
  });

  it('defaultPlot 调色板类别驱动顺序比例尺', () => {
    const root = expandOf(baseSpec({ defaultPlot: { palette: { categorical: ['#111111', '#222222'] } } }));
    const markLayer = root.children[0] as IRScope;
    const colorScopes = markLayer.children as Array<IRScope>;

    expect(colorScopes.map(scope => scope.defaults?.node?.style?.fill)).toEqual(['#111111', '#222222']);
  });

  it('defaultPlot 的 sequential 方案到达实际比例尺消费者', () => {
    const root = expandOf(
      baseSpec({
        defaultPlot: { palette: { sequential: 'theme-sequential' } },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
          { type: 'sequential', name: 'color', domain: [0, 100] },
        ],
        marks: [
          {
            type: 'point',
            encodings: {
              color: { field: 'value', scale: 'color' },
              position: { x: { field: 'x' }, y: { field: 'y' } },
            },
          },
        ],
      }),
      {
        colorSchemes: {
          'theme-sequential': (t: number): string => (t < 0.5 ? '#102030' : '#d0e0f0'),
        },
      },
    );
    const layers = (root.children[0] as IRScope).children as Array<IRScope>;

    expect(layers.map(layer => layer.defaults?.node?.style?.fill)).toEqual(['#102030', '#d0e0f0']);
    expect(layers.map(layer => layer.children.length)).toEqual([1, 2]);
  });

  it('显式比例尺值域与标记常量颜色优先于调色板默认值', () => {
    const root = expandOf(
      baseSpec({
        defaultPlot: { palette: { categorical: ['#111111', '#222222'] } },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
          { type: 'ordinal', name: 'color', range: ['#333333', '#444444'] },
        ],
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            properties: { color: '#555555' },
          },
          {
            type: 'point',
            encodings: {
              color: { field: 'city', scale: 'color' },
              position: { x: { field: 'x' }, y: { field: 'y' } },
            },
          },
        ],
      }),
    );
    const [constantLayer, ordinalLayer] = root.children as Array<IRScope>;

    expect(constantLayer.defaults?.node?.style?.fill).toBe('#555555');
    expect((ordinalLayer.children[0] as IRScope).defaults?.node?.style?.fill).toBe('#333333');
  });

  it('defaultPlot 调色板驱动无颜色编码的标记', () => {
    const root = expandOf(
      baseSpec({
        marks: [
          { type: 'path', encodings: { order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } } },
          { type: 'interval', encodings: { position: { x: { field: 'x' }, y: { field: 'value' } } } },
        ],
        defaultPlot: { palette: { categorical: ['#0f766e', '#f97316'] } },
      }),
    );
    const [lineLayer, intervalLayer] = root.children as Array<IRScope>;

    expect(lineLayer.defaults?.path?.style?.stroke).toBe('#0f766e');
    expect(intervalLayer.defaults?.node?.style?.fill).toBe('#f97316');
  });

  it('轴默认值与本地引导字段合并，同时保留源字段优先级', () => {
    const root = expandOf(
      baseSpec({
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            grid: { stroke: '#ef4444', dashOffset: 2 },
            tickLabels: { textColor: '#2563eb' },
          },
        ],
        defaultPlot: {
          axis: {
            line: { lineCap: 'round' },
            ticks: { mark: { kind: 'shape', shape: 'circle', size: 4, fill: '#111827' } },
            grid: { stroke: '#94a3b8', opacity: 0.4, dashPattern: [4, 2], dashOffset: 5 },
            tickLabels: { textColor: '#475569', font: { size: 10 } },
          },
        },
      }),
    );
    const gridPath = pathsOf(root).find(path => path.style?.opacity === 0.4);

    expect(gridPath?.style?.stroke).toBe('#ef4444');
    expect(gridPath?.style?.dashPattern).toEqual([4, 2]);
    expect(gridPath?.style?.dashOffset).toBe(2);
    expect(pathsOf(root).some(path => path.style?.lineCap === 'round')).toBe(true);
    expect(nodesOf(root).some(node => node.shape === 'circle' && node.style?.fill === '#111827')).toBe(true);

    const labels = nodesOf(root).filter(node => node.text !== undefined && node.style?.textColor !== undefined);

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(label => label.style?.textColor === '#2563eb')).toBe(true);
    expect(labels.every(label => label.style?.font?.size === 10)).toBe(true);
  });

  it('版式默认值提供辅助线文本，专用与显式字体按字段继承合并', () => {
    const root = expandOf(
      baseSpec({
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            title: { text: 'Revenue', textColor: '#dc2626', font: { weight: 700 } },
          },
        ],
        defaultPlot: {
          typography: { font: { family: 'Source Serif 4', size: 15 }, textColor: '#0f766e', lineHeight: 1.4 },
          axis: { tickLabels: { textColor: '#2563eb', font: { size: 10 } } },
        },
      }),
    );
    const textNodes = nodesOf(root).filter(node => node.text !== undefined);
    const title = textNodes.find(node => node.text === 'Revenue');
    const tickLabels = textNodes.filter(node => node.text !== 'Revenue');

    expect(tickLabels.length).toBeGreaterThan(0);
    expect(tickLabels.every(label => label.style?.font?.family === 'Source Serif 4')).toBe(true);
    expect(tickLabels.every(label => label.style?.font?.size === 10)).toBe(true);
    expect(tickLabels.every(label => label.style?.textColor === '#2563eb')).toBe(true);
    expect(tickLabels.every(label => label.layout?.lineHeight === 1.4)).toBe(true);
    expect(title).toMatchObject({
      style: { textColor: '#dc2626', font: { family: 'Source Serif 4', size: 15, weight: 700 } },
      layout: { lineHeight: 1.4 },
    });
  });

  it('轴局部布局与方向覆盖 Plot 默认值', () => {
    const root = expandOf(
      baseSpec({
        guides: [
          { type: 'axis', dimension: 'x', tickLabels: { rotate: 0, layout: false, textColor: '#0891b2' } },
          { type: 'axis', dimension: 'y', title: { text: 'y', orientation: 'horizontal' } },
        ],
        defaultPlot: { axis: { tickLabels: { rotate: -90 }, title: { rotate: 90, padding: 20 } } },
      }),
    );
    const labels = nodesOf(root).filter(node => node.style?.textColor === '#0891b2');
    const title = nodesOf(root).find(node => node.text === 'y');

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(label => label.rotate === 0)).toBe(true);
    expect(title?.rotate).toBe(0);
  });

  it('不根据默认值和规则凭空创建轴、图例、网格或标记对象', () => {
    const compilePlot = (spec: IRPlot) =>
      compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        { composites: createPlotCompositeDefinitions({ d: ROWS }), padding: 0 },
      ).scene;

    const baseline = compilePlot(
      baseSpec({ marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }] }),
    );
    const themed = compilePlot(
      baseSpec({
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        defaultPlot: {
          axis: { line: false, ticks: { mark: false }, tickLabels: false, title: false, grid: false },
          legend: { swatchSize: 24 },
        },
        plotRules: [{ select: { dimension: 'x' }, axis: { line: false, grid: false } }],
      }),
    );
    const baselinePrimitives = flattenPrimitives(baseline.primitives);
    const themedPrimitives = flattenPrimitives(themed.primitives);

    expect(themedPrimitives.map(primitive => primitive.type)).toEqual(
      baselinePrimitives.map(primitive => primitive.type),
    );
    expect(themedPrimitives.filter(primitive => primitive.type === 'text')).toHaveLength(0);
    expect(themedPrimitives.filter(primitive => primitive.type === 'path')).toHaveLength(0);
    expect(themedPrimitives.filter(primitive => primitive.type === 'ellipse')).toHaveLength(ROWS.length);
  });
});
