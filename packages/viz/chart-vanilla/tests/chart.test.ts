import type { IRChartSource } from '@retikz/chart';
import { defineChartTheme } from '@retikz/chart';
import { defineTheme } from '@retikz/core';
import {
  applyDataTransforms,
  createDataView,
  resolveDataTransformRegistry,
  defineDataTransformImplementation,
  defineDataRegressionImplementation,
  defineDataTransform,
  defineDataRegression,
} from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { definePlotTheme } from '@retikz/plot';
import type { AnyInputEmbed } from '@retikz/vanilla';
import { compileToScene, normalizeScene, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import { renderChart } from '../src';
import {
  bubbleChart,
  connectedScatterChart,
  rangedDotChart,
  regressionChart,
  scatterChart,
  stripChart,
} from '../src/point';

const sourceOf = (chart: AnyInputEmbed): IRChartSource =>
  normalizeScene(scene({ children: [chart] })).ir.children[0] as IRChartSource;

const rows = [
  { x: 1, y: 2, size: 3, order: 1 },
  { x: 2, y: 4, size: 5, order: 2 },
];

const regressionRows = [
  { x: 1, y: 2, species: 'setosa' },
  { x: 2, y: 4, species: 'setosa' },
  { x: 1, y: 3, species: 'versicolor' },
  { x: 2, y: 5, species: 'versicolor' },
];

type ScenePrimitiveLike = Readonly<{
  id?: string;
  children?: ReadonlyArray<ScenePrimitiveLike>;
}>;

const sceneIdsOf = (primitives: ReadonlyArray<ScenePrimitiveLike>): Array<string> =>
  primitives.flatMap(primitive => [
    ...(primitive.id === undefined ? [] : [primitive.id]),
    ...sceneIdsOf(primitive.children ?? []),
  ]);

describe('Chart Vanilla 编写', () => {
  it('Chart 单独安装 Plot 扩展路径使用的 Ribbon 能力', () => {
    const chart = scatterChart({
      rows,
      encodings: { x: 'x', y: 'y' },
      plotExtension: {
        marks: [
          {
            type: 'link',
            id: 'flow',
            contributeToDomain: true,
            encodings: { from: { x: { value: 1 }, y: { value: 2 } }, to: { x: { value: 2 }, y: { value: 4 } } },
            properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 12 } }, fill: '#795abc' },
          },
        ],
      },
    });
    expect(renderChart(chart).svg).toContain('#795abc');
  });

  it('创建 Bubble Source、一个运行时数据集及其具体提供者贡献', () => {
    const chart = bubbleChart({
      rows,
      dataReference: 'bubble.rows',
      encodings: { x: 'x', y: 'y', size: 'size' },
    });

    expect(sourceOf(chart)).toMatchObject({
      type: 'point',
      data: { reference: 'bubble.rows' },
      recipe: { chartType: 'bubble', encodings: { size: 'size' } },
    });
    expect({ [chart.props.dataReference ?? 'chart.data']: chart.props.rows }).toEqual({ 'bubble.rows': rows });
  });

  it('通过与其他点图相同的 SSR 路径渲染气泡', () => {
    const chart = bubbleChart({
      id: 'bubble',
      rows,
      encodings: { x: 'x', y: 'y', size: 'size' },
    });
    const rendered = renderChart(chart);

    expect(rendered.svg).toContain('<svg');
    expect(sceneIdsOf(rendered.compileResult.scene.primitives)).toContain('bubble');
  });

  it('创建回归 Source、数据集绑定及其具体提供者贡献', () => {
    const chart = regressionChart({
      rows: regressionRows,
      dataReference: 'regression.rows',
      encodings: { x: 'x', y: 'y', series: 'species' },
      properties: { method: { kind: 'linear' }, sampleCount: 8 },
    });

    expect(sourceOf(chart)).toMatchObject({
      namespace: 'chart',
      type: 'point',
      data: { reference: 'regression.rows' },
      recipe: {
        chartType: 'regression',
        encodings: { x: 'x', y: 'y', series: 'species' },
        properties: { method: { kind: 'linear' }, sampleCount: 8 },
      },
    });
    expect({ [chart.props.dataReference ?? 'chart.data']: chart.props.rows }).toEqual({
      'regression.rows': regressionRows,
    });
  });

  it('通过 SSR 渲染分组回归，无需序列化运行时定义', () => {
    const chart = regressionChart({
      id: 'regression',
      rows: regressionRows,
      encodings: { x: 'x', y: 'y', series: 'species' },
      properties: { sampleCount: 8, extraMethods: [{ method: { kind: 'power' }, trend: { stroke: '#ff0000' } }] },
    });
    const rendered = renderChart(chart);
    const serializedSource = JSON.stringify(sourceOf(chart));

    expect(rendered.svg).toContain('<svg');
    expect(rendered.svg).toContain('#ff0000');
    expect((rendered.svg.match(/<ellipse\b/g) ?? []).length).toBe(regressionRows.length);
    expect(sceneIdsOf(rendered.compileResult.scene.primitives)).toContain('regression');
    expect(serializedSource).not.toMatch(/providers|definitions|schema|apply|lowerOptions/iu);
    expect(JSON.parse(serializedSource)).toEqual(sourceOf(chart));
  });

  it('不公开通用 Chart 编写路径', async () => {
    const module = await import('../src');

    expect(module).not.toHaveProperty('createChart');
    expect(module).not.toHaveProperty('normalizeChart');
  });

  it('转发命名主题定义和 Plot 下沉选项，而不将它们放入 Source 中', () => {
    const chartThemeDefinitions = [
      defineChartTheme({ name: 'scatter-theme', resolve: () => ({ defaults: { layout: { gap: 8 } } }) }),
    ];
    const lowerOptions = { datasetFieldMaps: { rows: { x: 'x' } } } as const;
    const result = scatterChart({
      rows,
      encodings: { x: 'x', y: 'y' },
      chartThemeDefinitions,
      lowerOptions,
    });

    expect(result.props.chartThemeDefinitions).toBe(chartThemeDefinitions);
    expect(result.props.lowerOptions).toBe(lowerOptions);
    expect(sourceOf(result)).not.toHaveProperty('chartThemeDefinitions');
  });

  it('在编写结果和 SSR 中保留 Core 宿主主题和主题定义', () => {
    const hostTheme = defineTheme({
      name: 'host-style',
      resolve: () => ({ tokens: { palette: { categorical: ['#123456'] } } }),
    });
    const result = scatterChart({
      rows,
      encodings: { x: 'x', y: 'y' },
      theme: { name: 'host-style', mode: 'dark' },
      themeDefinitions: [hostTheme],
      chartThemeDefinitions: [
        defineChartTheme({
          name: 'host-style',
          resolve: theme => ({ defaults: { background: { fill: theme.mode === 'dark' ? '#0b0b0c' : '#ffffff' } } }),
        }),
      ],
      lowerOptions: {
        definitions: { plotThemeDefinitions: [definePlotTheme({ name: 'host-style', resolve: () => ({}) })] },
      },
    });

    expect(result.props.theme).toEqual({ name: 'host-style', mode: 'dark' });
    expect(result.props.themeDefinitions).toEqual([hostTheme]);
    expect(sourceOf(result)).not.toHaveProperty('theme');
    expect(sourceOf(result)).not.toHaveProperty('chartThemeDefinitions');
    expect(renderChart(result).svg).toContain('#123456');
  });

  it('将显式 Chart 默认值写入 Source，同时在宿主结果中保留 Core 主题', () => {
    const result = scatterChart({
      rows,
      encodings: { x: 'x', y: 'y' },
      defaultChart: { background: { fill: '#abcdef' } },
    });

    expect(sourceOf(result).defaultChart).toEqual({ background: { fill: '#abcdef' } });
    expect(result).not.toHaveProperty('theme');
  });

  it('通过具体工厂转发稀疏点配方辅助线控制', () => {
    const scatter = scatterChart({
      rows,
      encodings: { x: 'x', y: 'y', size: 'size' },
      guides: { axis: false, grid: false, legend: false },
    });
    const strip = stripChart({
      rows,
      encodings: {
        x: { field: 'x', scale: { operation: { type: 'point', name: 'x' } } },
        y: { field: 'y', scale: { operation: { type: 'linear', name: 'y' } } },
      },
      guides: { grid: false },
    });

    expect(sourceOf(scatter).recipe.guides).toEqual({ axis: false, grid: false, legend: false });
    expect(sourceOf(strip).recipe.guides).toEqual({ grid: false });
  });

  it('通过每个点工厂的共享帮助程序路由 Core 宿主主题元数据', () => {
    const factories = [
      () => scatterChart({ rows, encodings: { x: 'x', y: 'y' }, theme: { mode: 'dark' } }),
      () => bubbleChart({ rows, encodings: { x: 'x', y: 'y', size: 'size' }, theme: { mode: 'dark' } }),
      () =>
        regressionChart({
          rows: regressionRows,
          encodings: { x: 'x', y: 'y' },
          theme: { mode: 'dark' },
        }),
      () =>
        connectedScatterChart({
          rows,
          encodings: { x: 'x', y: 'y', order: 'order' },
          theme: { mode: 'dark' },
        }),
      () =>
        rangedDotChart({
          rows,
          encodings: { category: 'x', start: 'y', end: 'size' },
          theme: { mode: 'dark' },
        }),
    ];

    for (const create of factories) {
      const result = create();

      expect(result.props.theme).toEqual({ mode: 'dark' });
      expect(sourceOf(result)).not.toHaveProperty('theme');
      expect(sourceOf(result)).not.toHaveProperty('theme');
    }
  });

  it('与 Chart 解析结果和 Plot 下沉共享自定义转换定义，无需序列化运行时', () => {
    const copyField = defineDataTransform({
      kind: 'copy-chart-field',
      paramsSchema: strictObject({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: operation => ({
        kind: 'preserve',
        outputs: [{ field: operation.params.as, type: { from: operation.params.field } }],
      }),
    });
    const copyFieldImplementation = defineDataTransformImplementation({
      definition: copyField,
      apply: (inputRows, operation) =>
        inputRows.map(row => ({ ...row, [operation.params.as]: row[operation.params.field] })),
    });
    const chart = scatterChart({
      id: 'custom-transform',
      rows,
      encodings: {
        x: 'copiedX',
        y: 'y',
      },
      plotExtension: {
        transform: [{ operation: { kind: 'copy-chart-field', params: { field: 'x', as: 'copiedX' } } }],
      },
      lowerOptions: {
        definitions: { dataTransforms: [copyField] },
        implementations: { dataTransforms: [copyFieldImplementation] },
      },
    });

    expect(renderChart(chart).svg.match(/<ellipse/g)).toHaveLength(rows.length);
    expect(JSON.stringify(sourceOf(chart))).toContain('copy-chart-field');
    expect(JSON.stringify(sourceOf(chart))).not.toMatch(/outputModel|apply/);

    const prepared = applyDataTransforms(
      createDataView(rows, [
        { name: 'x', type: 'continuous' },
        { name: 'y', type: 'continuous' },
      ]),
      [{ kind: 'copy-chart-field', params: { field: 'x', as: 'copiedX' } }],
      {
        registries: { transforms: resolveDataTransformRegistry([copyField]) },
        dataTransformImplementations: [copyFieldImplementation],
      },
    ).dataView;
    expect(prepared.rows.map(row => row.copiedX)).toEqual(rows.map(row => row.x));
    expect(prepared.model).toContainEqual(expect.objectContaining({ name: 'copiedX', type: 'continuous' }));
    const fromResult = scatterChart({
      rows: [...prepared.rows],
      dataModel: [...prepared.model],
      encodings: { x: 'copiedX', y: 'y' },
    });
    expect(renderChart(fromResult).svg.match(/<ellipse/g)).toHaveLength(rows.length);
    expect(sourceOf(fromResult).plotExtension).toBeUndefined();
  });

  it('将类型化点工厂标准化为族加上 chartType Source IR', () => {
    const scatter = scatterChart({ rows, encodings: { x: 'x', y: 'y' } });

    expect(sourceOf(scatter)).toMatchObject({ type: 'point', recipe: { chartType: 'scatter' } });
    expect(sourceOf(scatter)).not.toHaveProperty('config');
  });

  it('通过 Core 适配器保留 Chart、派生 Plot、标记和 Plot 区域标识', () => {
    const chart = scatterChart({
      id: 'scatter',
      rows,
      encodings: { x: 'x', y: 'y' },
      layout: { width: 320, height: 200 },
      lowerOptions: { provenance: true, datumProvenance: true },
    });
    const rendered = renderChart(chart, { output: { width: 320, height: 200 } });

    expect(rendered.svg).toContain('<svg');
    expect(rendered.compileResult.scene.primitives).toHaveLength(1);
    expect(sceneIdsOf(rendered.compileResult.scene.primitives)).toEqual(
      expect.arrayContaining(['scatter', 'scatter/plot', 'scatter/plot.mark.0', 'scatter/plot.plotArea']),
    );
  });

  it('显式宽高直接决定取景，输出尺寸只改变显示尺寸', () => {
    const chart = scatterChart({
      rows,
      encodings: { x: 'x', y: 'y' },
      layout: { width: 320, height: 200 },
    });
    const rendered = renderChart(chart);
    const scaled = renderChart(chart, { output: { width: 640, height: 400 } });

    expect(rendered.compileResult.scene.layout).toEqual({ x: 0, y: 0, width: 320, height: 200 });
    expect(rendered.svg).toContain('viewBox="0 0 320 200"');
    expect(scaled.compileResult.scene.layout).toEqual(rendered.compileResult.scene.layout);
    expect(scaled.svg).toContain('width="640" height="400"');
    expect(scaled.svg).toContain('viewBox="0 0 320 200"');
  });

  it.each([undefined, { width: 320 }])('没有完整布局尺寸时保留自动取景与显式 padding：%j', layout => {
    const chart = scatterChart({ rows, encodings: { x: 'x', y: 'y' }, layout });
    const automatic = renderChart(chart).compileResult.scene.layout;
    const unpadded = renderChart(chart, { compile: { padding: 0 } }).compileResult.scene.layout;

    expect(automatic.width).toBeCloseTo(unpadded.width + 20);
    expect(automatic.height).toBeCloseTo(unpadded.height + 20);
  });

  it('不会为没有来源追溯的匿名 Chart 合成 Scene id', () => {
    const chart = scatterChart({ rows, encodings: { x: 'x', y: 'y' } });
    const rendered = renderChart(chart);

    expect(sceneIdsOf(rendered.compileResult.scene.primitives)).toEqual([]);
  });
});

describe('自定义回归 SSR', () => {
  it('消费运行时定义并仅在 Source 中保留 JSON 方法参数', () => {
    const definition = defineDataRegression({
      kind: 'identity-fit',
      schema: strictObject({ kind: literal('identity-fit') }),
    });
    const definitionImplementation = defineDataRegressionImplementation({
      definition,
      fit: () => ({ predict: x => x }),
    });
    const chart = regressionChart({
      rows: regressionRows,
      encodings: { x: 'x', y: 'y' },
      properties: { method: { kind: 'identity-fit' }, trend: { curve: 'catmullRom' } },
      lowerOptions: {
        definitions: { dataRegressions: [definition] },
        implementations: { dataRegressions: [definitionImplementation] },
      },
    });
    const rendered = renderChart(chart);

    expect(rendered.svg).toContain('<svg');
    expect((rendered.svg.match(/<ellipse\b/g) ?? []).length).toBe(regressionRows.length);
    expect(JSON.stringify(sourceOf(chart))).not.toMatch(/dataRegressions|predict|schema/);
  });

  it('通过 lowerOptions 透传 Plot warnings 与 onWarning、验证同目标回退并支持多 Chart 隔离配置', () => {
    const plotWarnings: Array<{ code: string; channel: string }> = [];
    const coreWarnings: Array<string> = [];
    const chart = bubbleChart({
      rows: [
        { x: 1, y: 2, size: -3 },
        { x: 2, y: 4, size: 5 },
      ],
      encodings: { x: 'x', y: 'y', size: 'size' },
      lowerOptions: {
        onWarning: warning => plotWarnings.push({ code: warning.code, channel: warning.channel }),
      },
    });
    const rendered = renderChart(chart, {
      compile: { onWarn: warning => coreWarnings.push(warning.code) },
    });
    expect(rendered.svg).toContain('<svg');
    // 异常行回退保留默认气泡半径（两个数据点均渲染为椭圆，未因负 size 丢失点）
    const collectEllipses = (
      primitives: ReadonlyArray<{ type: string; fillOpacity?: number; children?: ReadonlyArray<unknown> }>,
    ): Array<{ type: string; fillOpacity?: number }> =>
      primitives.flatMap(primitive =>
        primitive.type === 'group' && Array.isArray(primitive.children)
          ? collectEllipses(
              primitive.children as ReadonlyArray<{
                type: string;
                fillOpacity?: number;
                children?: ReadonlyArray<unknown>;
              }>,
            )
          : primitive.type === 'ellipse'
            ? [primitive]
            : [],
      );
    const dataEllipses = collectEllipses(rendered.compileResult.scene.primitives).filter(
      primitive => primitive.fillOpacity === 0.7,
    );
    expect(dataEllipses).toHaveLength(2);
    expect(plotWarnings).toEqual([{ code: 'invalid-channel-value', channel: 'size' }]);
    expect(coreWarnings).toContain('invalid-channel-value');

    const silenced: Array<unknown> = [];
    renderChart(
      bubbleChart({
        rows: [
          { x: 1, y: 2, size: -3 },
          { x: 2, y: 4, size: 5 },
        ],
        encodings: { x: 'x', y: 'y', size: 'size' },
        lowerOptions: { warnings: [], onWarning: warning => silenced.push(warning) },
      }),
    );
    expect(silenced).toEqual([]);

    // 同一 Scene 内两个兄弟 Chart 拥有不同 warnings / onWarning 互不干扰
    const firstChartWarnings: Array<string> = [];
    const secondChartWarnings: Array<string> = [];
    const multiScene = scene({
      children: [
        bubbleChart({
          dataReference: 'c1',
          rows: [
            { x: 1, y: 2, size: -3 },
            { x: 2, y: 4, size: 5 },
          ],
          encodings: { x: 'x', y: 'y', size: 'size' },
          lowerOptions: { warnings: [], onWarning: w => firstChartWarnings.push(w.code) },
        }),
        bubbleChart({
          dataReference: 'c2',
          rows: [
            { x: 1, y: 2, size: -3 },
            { x: 2, y: 4, size: 5 },
          ],
          encodings: { x: 'x', y: 'y', size: 'size' },
          lowerOptions: { onWarning: w => secondChartWarnings.push(w.code) },
        }),
      ],
    });
    compileToScene(multiScene);
    expect(firstChartWarnings).toEqual([]);
    expect(secondChartWarnings).toEqual(['invalid-channel-value']);
  });

  it('T14: scatterChart 通过 plotExtension.guides 透传轴刻度标签避让策略并渲染两层错行坐标', () => {
    const denseRows = [
      { x: 100000, y: 1 },
      { x: 200000, y: 2 },
      { x: 300000, y: 3 },
      { x: 400000, y: 4 },
      { x: 500000, y: 5 },
      { x: 600000, y: 6 },
    ];
    const chart = scatterChart({
      rows: denseRows,
      encodings: { x: 'x', y: 'y' },
      layout: { width: 200, height: 160 },
      plotExtension: {
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            ticks: { values: [100000, 200000, 300000, 400000, 500000, 600000] },
            tickLabels: {
              layout: {
                avoid: [{ kind: 'stagger', rows: 2 }],
                bounds: { overflow: 'flush' },
              },
            },
          },
          { type: 'axis', dimension: 'y' },
        ],
      },
    });
    const rendered = renderChart(chart);
    const collectTexts = (
      primitives: ReadonlyArray<{
        type: string;
        y?: number;
        lines?: ReadonlyArray<{ text: string }>;
        children?: ReadonlyArray<unknown>;
      }>,
    ): Array<{ text: string; y: number }> =>
      primitives.flatMap(primitive =>
        primitive.type === 'group' && Array.isArray(primitive.children)
          ? collectTexts(
              primitive.children as ReadonlyArray<{
                type: string;
                y?: number;
                lines?: ReadonlyArray<{ text: string }>;
                children?: ReadonlyArray<unknown>;
              }>,
            )
          : primitive.type === 'text' && typeof primitive.y === 'number' && primitive.lines?.[0]
            ? [{ text: primitive.lines[0].text, y: primitive.y }]
            : [],
      );
    const xTicks = collectTexts(rendered.compileResult.scene.primitives as never).filter(item =>
      ['100000', '200000', '300000', '400000', '500000', '600000'].includes(item.text),
    );
    expect(xTicks).toHaveLength(6);
    expect(new Set(xTicks.map(item => Math.round(item.y))).size).toBe(2);
  });
});
