import { describe, expect, it } from 'vitest';

import { datumMeta } from '../../src/contract/provenance';
import * as view from '../../src/resolve/view';

type FacetViewResolver = (
  configuration: Record<string, unknown>,
  context: Record<string, unknown>,
) => Record<string, unknown>;

const plotFacetViewResolver = (): FacetViewResolver => {
  const resolver = (view as Record<string, unknown>).resolvePlotFacetView;

  expect(resolver, 'Plot view must export resolvePlotFacetView').toBeTypeOf('function');
  return resolver as FacetViewResolver;
};

describe('resolvePlotFacetView', () => {
  it('围绕配方坐标构建完整的视图结构', () => {
    const coordinate = { type: 'cartesian2D', x: 'billLength', y: 'flipperLength' };

    expect(
      plotFacetViewResolver()(
        { id: 'species', column: { field: 'species' }, spacing: { panelGap: 12 } },
        { coordinate },
      ),
    ).toEqual({
      defaultView: 'species',
      arrangements: [
        {
          kind: 'facet',
          id: 'species',
          coordinate,
          column: { field: 'species' },
          spacing: { panelGap: 12 },
        },
      ],
    });
  });

  it('在解析器上下文中保留显式视图名和面板 id 模板', () => {
    const panelCoordinate = { type: 'polar2D', angle: 'xScale', radius: 'yScale' };

    expect(
      plotFacetViewResolver()(
        { id: 'region', row: { field: 'region' }, empty: 'show' },
        {
          coordinate: panelCoordinate,
          view: 'regionTemplate',
          viewIdTemplate: '{arrangement}.panel.{row}.{column}',
        },
      ),
    ).toEqual({
      defaultView: 'regionTemplate',
      arrangements: [
        {
          kind: 'facet',
          id: 'region',
          view: 'regionTemplate',
          row: { field: 'region' },
          empty: 'show',
          coordinate: panelCoordinate,
          viewIdTemplate: '{arrangement}.panel.{row}.{column}',
        },
      ],
    });
  });

  it('分面值拒绝 NaN/Infinity 且元数据保持 JSON 可序列化', () => {
    const facet = {
      kind: 'facet' as const,
      id: 'f',
      coordinate: { type: 'cartesian2D' as const },
      view: 'v',
      row: { field: 'group' },
    };

    expect(() => view.resolveFacetPanels(facet, [{ group: Number.NaN }], new Set(['v']))).toThrow(/JSON scalar/);
    expect(() => view.resolveFacetPanels(facet, [{ group: Number.POSITIVE_INFINITY }], new Set(['v']))).toThrow(
      /JSON scalar/,
    );

    const panels = view.resolveFacetPanels(facet, [{ group: null }, { group: 'A' }], new Set(['v']));
    expect(panels.map(panel => panel.row)).toEqual([null, 'A']);

    const meta = datumMeta(
      { dataReference: 'd', datumProvenance: true },
      { markType: 'point', markIndex: 0, transformedIndex: 0, sourceIndex: 0, series: Number.NaN },
    );
    expect(meta.series).toBe('NaN');
    expect(JSON.parse(JSON.stringify(meta))).toEqual(meta);
  });

  it('多层分面元组选择器按有序元组整项匹配而不误命中交叉元组', () => {
    expect(view.doesFacetValueMatch(['North', 'East'], ['North', 'West'])).toBe(false);
    expect(view.doesFacetValueMatch(['North', 'East'], ['North', 'East'])).toBe(true);
    expect(view.doesFacetValueMatch(['North', 'East'], ['East', 'North'])).toBe(false);
    expect(view.doesFacetValueMatch(['North', 'East'], 'North')).toBe(true);
    expect(view.doesFacetValueMatch(1, '1')).toBe(false);
    expect(view.doesFacetValueMatch(1, 1)).toBe(true);
  });
});
