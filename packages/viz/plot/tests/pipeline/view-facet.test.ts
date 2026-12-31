import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { PlotLayerZIndex } from '../../src/pipeline/layer';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { frameByScopeOf, framesOf } from '../helpers/plan';
import { measureLabel } from '../helpers/text-measurement';

const salesRows = [
  { region: 'north', channel: 'online', month: 0, revenue: 0 },
  { region: 'north', channel: 'online', month: 1, revenue: 10 },
  { region: 'south', channel: 'online', month: 0, revenue: 100 },
  { region: 'south', channel: 'online', month: 1, revenue: 110 },
  { region: 'north', channel: 'store', month: 0, revenue: 4 },
];

const parsePlotIR = (spec: unknown): IRPlot => PlotSchema.parse(spec);

const facetArrangement = (arrangement: Record<string, unknown>): Record<string, unknown> => ({
  kind: 'facet',
  coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
  view: 'root',
  ...arrangement,
});

const baseFacetSpec = {
  namespace: 'plot',
  type: 'plot',
  data: { reference: 'sales' },
  scales: [
    { type: 'linear', name: 'xMonth' },
    { type: 'linear', name: 'yRevenue' },
  ],
  view: {
    defaultView: 'root',
    arrangements: [
      facetArrangement({
        id: 'region',
        column: { field: 'region', order: ['south'] },
        policy: { scale: { y: 'independent' } },
      }),
    ],
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'point',
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
    },
  ],
};

const expandOf = (
  spec: IRPlot,
  options: { width?: number; height?: number } = {},
  datasets: { sales: Array<Record<string, string | number>> } = { sales: salesRows },
): IRScope =>
  lowerPlotCandidate(spec, datasets, {
    layout: { width: options.width ?? 480, height: options.height ?? 300 },
    textMeasurer: measureLabel,
  }).child as IRScope;

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const allNodes = (child: IRChild): Array<IRNode> => {
  if (isNode(child)) return [child];
  if (!isScope(child)) return [];
  return child.children.flatMap(allNodes);
};

const allScopes = (child: IRChild): Array<IRScope> => {
  if (!isScope(child)) return [];
  return [child, ...child.children.flatMap(allScopes)];
};

const facetPanelsOf = (scope: IRScope): Array<IRScope> =>
  scope.children.filter(isScope).filter(child => child.meta?.source === 'plot' && child.meta.layer === 'facetPanel');

const facetLabelsOf = (scope: IRScope): Array<IRScope> =>
  allScopes(scope).filter(child => child.meta?.source === 'plot' && child.meta.layer === 'facetLabel');

const panelKeyOf = (panel: IRScope): string => String(panel.meta?.column ?? panel.meta?.row ?? '');

const facetPanelMetaOf = (panel: IRScope): NonNullable<IRScope['meta']> => panel.meta ?? {};

const tupleMetaMatches = (value: unknown, expected: ReadonlyArray<unknown>): boolean =>
  Array.isArray(value) && expected.every((item, index) => value[index] === item);

const translateOf = (scope: IRScope): { x: number; y: number } => {
  const translate = scope.transforms?.find(transform => transform.kind === 'translate');
  return { x: translate?.x ?? 0, y: translate?.y ?? 0 };
};

describe('分面网格数据路由下沉', () => {
  it('保留点号、下划线和不同类型分组值的独立面板', () => {
    const sales = ['a.b', 'a_b', 1, '1'].map((region, month) => ({ region, month, revenue: month }));
    const panels = facetPanelsOf(expandOf(parsePlotIR(baseFacetSpec), {}, { sales }));

    expect(panels.map(panel => panel.meta?.column)).toEqual(['a.b', 'a_b', 1, '1']);
  });

  it('分面排列自带坐标并支持省略 view 回退 id', () => {
    const coordinate = { type: 'cartesian2D', x: 'xMonth', y: 'alt' };
    const render = (explicitView: boolean) =>
      expandOf(
        parsePlotIR({
          ...baseFacetSpec,
          scales: [...baseFacetSpec.scales, { name: 'alt', type: 'linear', domain: [0, 500] }],
          view: {
            defaultView: explicitView ? 'other' : 'facets',
            arrangements: [
              {
                kind: 'facet',
                id: 'facets',
                coordinate,
                ...(explicitView ? { view: 'other' } : {}),
                column: { field: 'region' },
              },
            ],
          },
        }),
      );

    expect(allNodes(render(false))).toEqual(allNodes(render(true)));
    expect(allNodes(render(false))).toHaveLength(salesRows.length);
  });

  it('整图只输出一个图例，显式图层顺序作用于每个分面', () => {
    const root = expandOf(
      parsePlotIR({
        ...baseFacetSpec,
        scales: [...baseFacetSpec.scales, { type: 'ordinal', name: 'regions' }],
        guides: [{ type: 'legend', channel: 'color', scale: 'regions' }],
        marks: [
          {
            ...baseFacetSpec.marks[0],
            zIndex: 123,
            encodings: {
              ...baseFacetSpec.marks[0].encodings,
              color: { field: 'region', scale: 'regions' },
            },
          },
        ],
      }),
    );

    expect(root.children.filter(child => child.id === 'legend.color')).toHaveLength(1);
    const panels = facetPanelsOf(root);
    expect(panels).toHaveLength(2);
    for (const panel of panels) expect(panel.children.filter(isScope).some(child => child.zIndex === 123)).toBe(true);
    const fills = panels.map(
      panel =>
        allScopes(panel).find(scope => scope.defaults?.node?.style?.fill !== undefined)?.defaults?.node?.style?.fill,
    );
    expect(fills).not.toContain(undefined);
    expect(new Set(fills).size).toBe(2);
  });

  it('列 facet 按顺序生成面板范围', () => {
    const outer = expandOf(parsePlotIR(baseFacetSpec));
    const panels = facetPanelsOf(outer);

    expect(panels.map(panelKeyOf)).toEqual(['south', 'north']);
    expect(panels.map(panel => allNodes(panel).length)).toEqual([2, 3]);
  });

  it('行列空分面设为显示时生成所有组合', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            row: { field: 'region', order: ['north', 'south'] },
            column: { field: 'channel', order: ['online', 'store'] },
            empty: 'show',
          }),
        ],
      },
    };
    const outer = expandOf(parsePlotIR(spec));
    const panels = facetPanelsOf(outer);

    expect(panels).toHaveLength(4);
    expect(panels.map(panel => `${String(panel.meta?.row)}:${String(panel.meta?.column)}`)).toEqual([
      'north:online',
      'north:store',
      'south:online',
      'south:store',
    ]);
    expect(panels.map(panel => allNodes(panel).length)).toEqual([2, 1, 2, 0]);
  });

  it('多级行面路由元组面板值', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            row: [
              { field: 'region', order: ['north', 'south'] },
              { field: 'channel', order: ['online', 'store'] },
            ],
          }),
        ],
      },
    };
    const outer = expandOf(parsePlotIR(spec));
    const panels = facetPanelsOf(outer);

    expect(panels.map(panel => panel.meta?.row)).toEqual([
      ['north', 'online'],
      ['north', 'store'],
      ['south', 'online'],
    ]);
    expect(panels.map(panel => panel.id)).toEqual([
      'region-channel.panel.north.online._',
      'region-channel.panel.north.store._',
      'region-channel.panel.south.online._',
    ]);
    expect(panels.map(panel => allNodes(panel).length)).toEqual([2, 1, 2]);
  });

  it('多级分面按级别对行和列标签条进行分组', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            header: { row: true, column: true },
            row: [
              { field: 'region', order: ['north', 'south'] },
              { field: 'channel', order: ['online', 'store'] },
            ],
            column: [
              { field: 'region', order: ['north', 'south'] },
              { field: 'channel', order: ['online', 'store'] },
            ],
            empty: 'show',
          }),
        ],
      },
    };

    const outer = expandOf(parsePlotIR(spec));
    const labelSummary = facetLabelsOf(outer).map(label => ({
      dimension: label.meta?.dimension,
      level: label.meta?.level,
      value: label.meta?.value,
      startIndex: label.meta?.startIndex,
      span: label.meta?.span,
    }));

    expect(labelSummary.filter(label => label.dimension === 'column')).toEqual([
      { dimension: 'column', level: 1, value: 'online', startIndex: 0, span: 1 },
      { dimension: 'column', level: 1, value: 'store', startIndex: 1, span: 1 },
      { dimension: 'column', level: 1, value: 'online', startIndex: 2, span: 1 },
      { dimension: 'column', level: 1, value: 'store', startIndex: 3, span: 1 },
      { dimension: 'column', level: 0, value: 'north', startIndex: 0, span: 2 },
      { dimension: 'column', level: 0, value: 'south', startIndex: 2, span: 2 },
    ]);
    expect(labelSummary.filter(label => label.dimension === 'row')).toEqual([
      { dimension: 'row', level: 1, value: 'online', startIndex: 0, span: 1 },
      { dimension: 'row', level: 1, value: 'store', startIndex: 1, span: 1 },
      { dimension: 'row', level: 1, value: 'online', startIndex: 2, span: 1 },
      { dimension: 'row', level: 1, value: 'store', startIndex: 3, span: 1 },
      { dimension: 'row', level: 0, value: 'north', startIndex: 0, span: 2 },
      { dimension: 'row', level: 0, value: 'south', startIndex: 2, span: 2 },
    ]);
    expect(facetLabelsOf(outer).map(label => allNodes(label).map(node => node.text))).toEqual([
      ['online'],
      ['store'],
      ['online'],
      ['store'],
      ['north'],
      ['south'],
      ['online'],
      ['store'],
      ['online'],
      ['store'],
      ['north'],
      ['south'],
    ]);
  });

  it.each([
    { header: { row: false, column: true }, expectedDimension: 'column' },
    { header: { row: true, column: false }, expectedDimension: 'row' },
  ] as const)('构面标题可见性对于每个维度都是独立的', ({ header, expectedDimension }) => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            header,
            row: { field: 'channel', order: ['online', 'store'] },
            column: { field: 'region', order: ['north', 'south'] },
          }),
        ],
      },
    };

    const labels = facetLabelsOf(expandOf(parsePlotIR(spec)));

    expect(labels.map(label => label.meta?.dimension)).toEqual([expectedDimension, expectedDimension]);
  });

  it('小平面标签带支持显式与默认 header.gap', () => {
    const buildHeaderSpec = (headerGap?: number) => ({
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            header: { row: true, column: true, ...(headerGap !== undefined ? { gap: headerGap } : {}) },
            row: [
              { field: 'region', order: ['north', 'south'] },
              { field: 'channel', order: ['online', 'store'] },
            ],
            column: [
              { field: 'region', order: ['north', 'south'] },
              { field: 'channel', order: ['online', 'store'] },
            ],
            empty: 'show',
          }),
        ],
      },
    });

    const explicitPanels = facetPanelsOf(expandOf(parsePlotIR(buildHeaderSpec(12)), { width: 660, height: 480 }));
    const firstExplicit = explicitPanels.find(panel => {
      const meta = facetPanelMetaOf(panel);
      return tupleMetaMatches(meta.row, ['north']) && tupleMetaMatches(meta.column, ['north']);
    });
    const secondRowExplicit = explicitPanels.find(panel =>
      tupleMetaMatches(facetPanelMetaOf(panel).row, ['north', 'store']),
    );

    expect(firstExplicit).toBeDefined();
    expect(secondRowExplicit).toBeDefined();
    expect(translateOf(firstExplicit as IRScope).x).toBe(56);
    expect(translateOf(secondRowExplicit as IRScope).y).toBe(106);

    const defaultPanels = facetPanelsOf(expandOf(parsePlotIR(buildHeaderSpec()), { width: 660, height: 480 }));
    const firstDefault = defaultPanels.find(panel => {
      const meta = facetPanelMetaOf(panel);
      return tupleMetaMatches(meta.row, ['north']) && tupleMetaMatches(meta.column, ['north']);
    });

    expect(firstDefault).toBeDefined();
    expect(translateOf(firstDefault as IRScope).x).toBe(66);

    const zeroGapPanels = facetPanelsOf(expandOf(parsePlotIR(buildHeaderSpec(0)), { width: 660, height: 480 }));
    const firstZeroGap = zeroGapPanels.find(panel => {
      const meta = facetPanelMetaOf(panel);
      return tupleMetaMatches(meta.row, ['north']) && tupleMetaMatches(meta.column, ['north']);
    });

    expect(firstZeroGap).toBeDefined();
    expect(translateOf(firstZeroGap as IRScope).x).toBe(44);

    expect(() => expandOf(parsePlotIR(buildHeaderSpec(700)), { width: 660, height: 480 })).toThrow(/header\.gap/);
  });

  it('分面标题标签样式控制行旋转', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'channel',
            row: { field: 'channel', order: ['online', 'store'] },
            header: {
              row: {
                rotate: 0,
                maxTextWidth: 84,
                font: { size: 11 },
                textColor: '#334155',
              },
            },
          }),
        ],
      },
    };

    const parsed = parsePlotIR(spec);
    const outer = expandOf(parsed);
    const rowLabelNodes = facetLabelsOf(outer)
      .filter(label => label.meta?.dimension === 'row')
      .flatMap(allNodes);

    expect(rowLabelNodes.map(node => node.text)).toEqual(['online', 'store']);
    expect(rowLabelNodes.map(node => node.rotate)).toEqual([0, 0]);
    expect(rowLabelNodes.map(node => node.layout?.maxTextWidth)).toEqual([84, 84]);
    expect(rowLabelNodes.map(node => node.style?.textColor)).toEqual(['#334155', '#334155']);
  });

  it('排版在本地标题样式下提供构面标题默认值', () => {
    const spec = {
      ...baseFacetSpec,
      defaultPlot: {
        typography: {
          font: { family: 'Source Serif 4', size: 15 },
          textColor: '#0f766e',
          lineHeight: 1.4,
        },
      },
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            row: { field: 'region', order: ['north', 'south'] },
            column: { field: 'channel', order: ['online', 'store'] },
            header: {
              row: true,
              column: { textColor: '#2563eb', font: { weight: 700 } },
            },
          }),
        ],
      },
    };

    const outer = expandOf(parsePlotIR(spec));
    const rowNodes = facetLabelsOf(outer)
      .filter(label => label.meta?.dimension === 'row')
      .flatMap(allNodes);
    const columnNodes = facetLabelsOf(outer)
      .filter(label => label.meta?.dimension === 'column')
      .flatMap(allNodes);

    expect(rowNodes.length).toBeGreaterThan(0);
    expect(rowNodes.every(node => node.style?.textColor === '#0f766e')).toBe(true);
    expect(rowNodes.every(node => node.style?.font?.family === 'Source Serif 4' && node.style.font.size === 15)).toBe(
      true,
    );
    expect(rowNodes.every(node => node.layout?.lineHeight === 1.4)).toBe(true);
    expect(columnNodes.length).toBeGreaterThan(0);
    expect(columnNodes.every(node => node.style?.textColor === '#2563eb')).toBe(true);
    expect(
      columnNodes.every(
        node =>
          node.style?.font?.family === 'Source Serif 4' &&
          node.style.font.size === 15 &&
          node.style.font.weight === 700,
      ),
    ).toBe(true);
    expect(columnNodes.every(node => node.layout?.lineHeight === 1.4)).toBe(true);
  });

  it('小平面尺寸标签覆盖标题文本块', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'channel',
            row: {
              field: 'channel',
              order: ['online', 'store'],
              labels: [
                {
                  value: 'online',
                  label: [
                    { text: 'online', fill: '#0ea5e9', font: { size: 13, weight: 700 } },
                    { text: '24 commits', fill: '#64748b', font: { size: 9 } },
                  ],
                },
              ],
            },
            header: {
              row: {
                rotate: 0,
                font: { size: 10 },
                textColor: '#334155',
              },
            },
          }),
        ],
      },
    };

    const parsed = parsePlotIR(spec);
    const outer = expandOf(parsed);
    const rowLabelNodes = facetLabelsOf(outer)
      .filter(label => label.meta?.dimension === 'row')
      .flatMap(allNodes);

    expect(rowLabelNodes.map(node => node.text)).toEqual([
      [
        { text: 'online', fill: '#0ea5e9', font: { size: 13, weight: 700 } },
        { text: '24 commits', fill: '#64748b', font: { size: 9 } },
      ],
      'store',
    ]);
    expect(rowLabelNodes.map(node => node.style?.textColor)).toEqual(['#334155', '#334155']);
  });

  it('行列面将宽度高度视为图表总大小', () => {
    const rows = [
      { region: 'north', channel: 'online', month: 1, revenue: 58 },
      { region: 'south', channel: 'online', month: 1, revenue: 42 },
      { region: 'west', channel: 'online', month: 1, revenue: 76 },
      { region: 'north', channel: 'store', month: 1, revenue: 44 },
      { region: 'south', channel: 'store', month: 1, revenue: 36 },
      { region: 'west', channel: 'store', month: 1, revenue: 51 },
    ];
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        gap: 24,
        arrangements: [
          facetArrangement({
            id: 'region-channel',
            row: { field: 'channel', order: ['online', 'store'] },
            column: { field: 'region', order: ['north', 'south', 'west'] },
          }),
        ],
      },
    };

    const outer = expandOf(parsePlotIR(spec), { width: 660, height: 480 }, { sales: rows });
    const panels = facetPanelsOf(outer);
    const southOnline = panels.find(panel => {
      const meta = facetPanelMetaOf(panel);
      return meta.row === 'online' && meta.column === 'south';
    });
    const northStore = panels.find(panel => {
      const meta = facetPanelMetaOf(panel);
      return meta.row === 'store' && meta.column === 'north';
    });

    expect(southOnline).toBeDefined();
    expect(northStore).toBeDefined();
    expect(translateOf(southOnline as IRScope)).toEqual({ x: 228, y: 0 });
    expect(translateOf(northStore as IRScope)).toEqual({ x: 0, y: 252 });
  });

  it('独立 y 比例尺使用面板局部定义域', () => {
    const outer = expandOf(parsePlotIR(baseFacetSpec));
    const [south, north] = facetPanelsOf(outer);
    const southNodes = allNodes(south);
    const northNodes = allNodes(north);
    const southTopY = Math.min(...southNodes.map(node => (node.position as [number, number])[1]));
    const northTopY = Math.min(...northNodes.map(node => (node.position as [number, number])[1]));

    expect(northTopY).toBeCloseTo(southTopY, 6);
  });

  it('共享 y 比例使用所有面板行作为域', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [
          facetArrangement({
            id: 'region',
            column: { field: 'region', order: ['south'] },
            policy: { scale: { y: 'shared' } },
          }),
        ],
      },
    };
    const outer = expandOf(parsePlotIR(spec));
    const [south, north] = facetPanelsOf(outer);
    const southNodes = allNodes(south);
    const northNodes = allNodes(north);
    const southTopY = Math.min(...southNodes.map(node => (node.position as [number, number])[1]));
    const northTopY = Math.min(...northNodes.map(node => (node.position as [number, number])[1]));

    expect(northTopY).toBeGreaterThan(southTopY);
  });

  it('分面字段缺失时明确报错', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [facetArrangement({ id: 'missing', column: { field: 'missingField' } })],
      },
    };

    expect(() => expandOf(parsePlotIR(spec))).toThrow(/missingField/);
  });

  it('无 markPadding 分面仍写入 frameByCoordinateScopeId，且 Polar1D 分面独立辐条网格复用已解析帧半径', () => {
    const intervalFacetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'base',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'base',
            column: { field: 'g' },
          },
        ],
      },
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'k' }, y: { field: 'v' } } } }],
    });
    const intervalResult = lowerPlotCandidate(
      intervalFacetSpec,
      {
        d: [
          { g: 'A', k: 'x1', v: 4 },
          { g: 'B', k: 'x1', v: 8 },
        ],
      },
      { layout: { width: 400, height: 240 }, textMeasurer: measureLabel },
    );
    expect(frameByScopeOf(intervalResult.plan).size).toBe(2);

    const collectPaths = (child: IRChild): Array<IRPath> =>
      child.type === 'path'
        ? [child as IRPath]
        : child.type === 'scope'
          ? (child as IRScope).children.flatMap(collectPaths)
          : [];

    const polarBandSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'angle' }],
      view: {
        defaultView: 'panel',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'polar1D', x: 'angle', radius: 0.9 },
            view: 'panel',
            column: { field: 'panel' },
          },
        ],
      },
      marks: [{ type: 'point', viewId: 'panel', encodings: { position: { x: { field: 'cat' } } } }],
      guides: [{ type: 'axis', viewId: 'panel', dimension: 'x', grid: { applyTo: 'all' } }],
    });
    const loweredBand = lowerPlotCandidate(
      polarBandSpec,
      {
        d: [
          { panel: 'P1', cat: 'VeryLongCategoryLabelAlpha' },
          { panel: 'P1', cat: 'VeryLongCategoryLabelBeta' },
          { panel: 'P2', cat: 'VeryLongCategoryLabelAlpha' },
          { panel: 'P2', cat: 'VeryLongCategoryLabelBeta' },
        ],
      },
      { layout: { width: 480, height: 240 }, textMeasurer: measureLabel },
    );
    const pointNodes = allNodes(loweredBand.child).filter(
      node => node.text === undefined && node.position !== undefined,
    );
    const gridScopes = allScopes(loweredBand.child).filter(scope => scope.zIndex === PlotLayerZIndex.Grid);
    const gridPaths = gridScopes.flatMap(collectPaths);
    expect(pointNodes).toHaveLength(4);
    expect(gridScopes).toHaveLength(2);
    expect(gridPaths).toHaveLength(2);
    for (const path of gridPaths) {
      const move = path.children.at(0);
      const line = path.children.at(1);
      if (move?.kind === 'move' && line?.kind === 'line' && Array.isArray(move.to) && Array.isArray(line.to)) {
        const spokeRadius = Math.hypot(line.to[0] - move.to[0], line.to[1] - move.to[1]);
        const moveTo = move.to;
        expect(
          pointNodes.some(
            node =>
              Array.isArray(node.position) &&
              Math.abs(Math.hypot(node.position[0] - moveTo[0], node.position[1] - moveTo[1]) - spokeRadius) < 1e-4,
          ),
        ).toBe(true);
      }
    }

    const polarLinearSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360], domainPadding: 0 }],
      view: {
        defaultView: 'v',
        arrangements: [
          { kind: 'facet', id: 'f', coordinate: { type: 'polar1D', x: 'a' }, view: 'v', column: { field: 'g' } },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' } } } }],
      guides: [{ type: 'axis', dimension: 'x', grid: { applyTo: 'all' } }],
    });
    const loweredLinear = lowerPlotCandidate(
      polarLinearSpec,
      {
        d: [
          { g: 'A', a: 0 },
          { g: 'B', a: 90 },
        ],
      },
      { layout: { width: 400, height: 220 }, textMeasurer: measureLabel, provenance: true },
    );
    expect(allScopes(loweredLinear.child).filter(scope => scope.meta?.layer === 'grid')).toHaveLength(2);
  });

  it('分面反向 y 比例尺配合 containment 保持收敛方向，且显式/主题派发网格在分面与作用域中行为等价', () => {
    // 1. 分面内 reverse: true 比例尺配合 role-space jitter containment 不翻转目标方向
    const reversedFacetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], reverse: true, domainPadding: 0 },
      ],
      view: {
        defaultView: 'v',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'v',
            column: { field: 'g' },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            size: 8,
            autoPadding: false,
            placement: { adjustments: [{ kind: 'jitter', role: 'y', span: 12, seed: 2 }] },
          },
        },
      ],
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          grid: { applyTo: 'selected', select: { facet: { arrangement: 'f', column: ['A'] } } },
        },
      ],
    });
    const lowered = lowerPlotCandidate(
      reversedFacetSpec,
      {
        d: [
          { g: 'A', x: 2, y: 0 },
          { g: 'A', x: 8, y: 10 },
          { g: 'B', x: 2, y: 0 },
          { g: 'B', x: 8, y: 10 },
        ],
      },
      { layout: { width: 420, height: 220 }, textMeasurer: measureLabel, provenance: true },
    );
    const panelFrames = framesOf(lowered.plan);
    expect(panelFrames).toHaveLength(2);
    for (const frame of panelFrames) {
      const yRange = frame.roles.y?.scale?.range;
      expect(yRange).toBeDefined();
      // 正常 cartesian2D y range 为 [bottom, top]（递减）；reverse: true 翻转为 [top, bottom]（递增），containment 后仍保持递增方向
      expect(yRange![0]).toBeLessThan(yRange![1]);
    }
    // 2. applyTo: 'selected' 仅命中的分面 A 产出 grid；且主题默认网格在未显式配置 grid 时对两个分面均自动生效
    expect(allScopes(lowered.child).filter(scope => scope.meta?.layer === 'grid')).toHaveLength(1);
    const themeGridLowered = lowerPlotCandidate(
      PlotSchema.parse({
        ...reversedFacetSpec,
        guides: [{ type: 'axis', dimension: 'y' }],
      }),
      {
        d: [
          { g: 'A', x: 2, y: 0 },
          { g: 'A', x: 8, y: 10 },
          { g: 'B', x: 2, y: 0 },
          { g: 'B', x: 8, y: 10 },
        ],
      },
      { layout: { width: 420, height: 220 }, textMeasurer: measureLabel, provenance: true },
    );
    expect(allScopes(themeGridLowered.child).filter(scope => scope.meta?.layer === 'grid')).toHaveLength(2);
  });

  it('empty: drop 下 order 中缺席的分区值在编号前过滤，不留布局空槽', () => {
    const spec = {
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        gap: 20,
        arrangements: [
          facetArrangement({
            id: 'by-region',
            column: { field: 'region', order: ['north', 'missing', 'south'] },
            empty: 'drop',
          }),
        ],
      },
    };
    const outer = expandOf(
      parsePlotIR(spec),
      { width: 420, height: 220 },
      {
        sales: [
          { region: 'north', channel: 'online', month: 1, revenue: 10 },
          { region: 'south', channel: 'online', month: 1, revenue: 20 },
        ],
      },
    );
    const panels = facetPanelsOf(outer);
    expect(panels).toHaveLength(2);
    // 2 列面板（无 missing 空槽）：420 宽 - 20 gap = 200 每列，第二列起点为 220
    expect(translateOf(panels[0])).toEqual({ x: 0, y: 0 });
    expect(translateOf(panels[1])).toEqual({ x: 220, y: 0 });
  });

  it('0 面板空分面仍在编译期 fail-loud 校验 Link 未知目标引用与静态声明冲突', () => {
    const unknownTargetSpec = parsePlotIR({
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [facetArrangement({ id: 'by-region', column: { field: 'region' } })],
      },
      marks: [
        {
          type: 'link',
          encodings: {
            from: { mark: 'missingMark', key: { value: 'k' } },
            to: { x: { value: 1 }, y: { value: 1 } },
          },
        },
      ],
    });
    expect(() => expandOf(unknownTargetSpec, { width: 420, height: 220 }, { sales: [] })).toThrow(
      /Unknown target mark.*missingMark/,
    );

    const outOfOrderTargetSpec = parsePlotIR({
      ...baseFacetSpec,
      view: {
        ...baseFacetSpec.view,
        arrangements: [facetArrangement({ id: 'by-region', column: { field: 'region' } })],
      },
      marks: [
        {
          type: 'link',
          encodings: {
            from: { mark: 'late', key: { value: 'k' } },
            to: { x: { value: 1 }, y: { value: 1 } },
          },
        },
        {
          id: 'late',
          type: 'point',
          anchorId: { field: 'region' },
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
        },
      ],
    });
    expect(() => expandOf(outOfOrderTargetSpec, { width: 420, height: 220 }, { sales: [] })).toThrow(
      /declared before|late/i,
    );

    const invalidStaticLinkSpec: IRPlot = {
      ...parsePlotIR({
        ...baseFacetSpec,
        view: {
          ...baseFacetSpec.view,
          arrangements: [facetArrangement({ id: 'by-region', column: { field: 'region' } })],
        },
      }),
      marks: [
        {
          id: 'badLink',
          type: 'link',
          encodings: {
            from: { x: { value: 0 }, y: { value: 0 } },
            to: { x: { value: 1 }, y: { value: 1 } },
          },
          properties: { projection: 'screen', projectionOptions: { mode: 'arc' } },
        },
      ],
    };
    expect(() => expandOf(invalidStaticLinkSpec, { width: 420, height: 220 }, { sales: [] })).toThrow(
      /cannot use projectionOptions with screen projection/,
    );
  });
});
