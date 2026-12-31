import type { IRSpacingScalar } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { buildDatumMeta } from '../../src/pipeline/provenance';
import {
  doesFacetValueMatch,
  mergePlotMargin,
  resolveArrangementGap,
  resolveFacetPanels,
  resolvePlotFacetView,
  withAxisGapOffsets,
} from '../../src/resolve/view';
import type { IRPlotGuide } from '../../src/schemas';

describe('resolvePlotFacetView 与分面解析', () => {
  it('围绕配方坐标构建完整的视图结构', () => {
    const coordinate = { type: 'cartesian2D' as const, x: 'billLength', y: 'flipperLength' };

    expect(resolvePlotFacetView({ id: 'species', column: { field: 'species' }, gap: 12 }, { coordinate })).toEqual({
      defaultView: 'species',
      arrangements: [
        {
          kind: 'facet',
          id: 'species',
          coordinate,
          column: { field: 'species' },
          gap: 12,
        },
      ],
    });
  });

  it('在解析器上下文中保留显式视图名和面板 id 模板', () => {
    const panelCoordinate = { type: 'polar2D' as const, x: 'xScale', y: 'yScale' };

    expect(
      resolvePlotFacetView(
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

    expect(() => resolveFacetPanels(facet, [{ group: Number.NaN }], new Set(['v']))).toThrow(/JSON scalar/);
    expect(() => resolveFacetPanels(facet, [{ group: Number.POSITIVE_INFINITY }], new Set(['v']))).toThrow(
      /JSON scalar/,
    );

    const panels = resolveFacetPanels(facet, [{ group: null }, { group: 'A' }], new Set(['v']));
    expect(panels.map(panel => panel.row)).toEqual([null, 'A']);

    const meta = buildDatumMeta('d', {
      markType: 'point',
      markIndex: 0,
      transformedIndex: 0,
      sourceIndex: 0,
      series: Number.NaN,
    });
    expect(meta.series).toBe('NaN');
    expect(JSON.parse(JSON.stringify(meta))).toEqual(meta);
  });

  it('多层分面元组选择器按有序元组整项匹配而不误命中交叉元组', () => {
    expect(doesFacetValueMatch(['North', 'East'], ['North', 'West'])).toBe(false);
    expect(doesFacetValueMatch(['North', 'East'], ['North', 'East'])).toBe(true);
    expect(doesFacetValueMatch(['North', 'East'], ['East', 'North'])).toBe(false);
    expect(doesFacetValueMatch(['North', 'East'], 'North')).toBe(true);
    expect(doesFacetValueMatch(1, '1')).toBe(false);
    expect(doesFacetValueMatch(1, 1)).toBe(true);
  });
});

describe('Plot 根级留白与轴间隙偏移解析', () => {
  it('mergePlotMargin 按 BoxSpacing 优先级展开并保留未指定边', () => {
    expect(mergePlotMargin(16, undefined)).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
    expect(mergePlotMargin({ x: 24 }, undefined)).toEqual({ left: 24, right: 24 });
    expect(mergePlotMargin({ default: 10, x: 20, left: 0 }, undefined)).toEqual({
      top: 10,
      right: 20,
      bottom: 10,
      left: 0,
    });
    expect(mergePlotMargin({ default: 10, y: 18 }, { top: 4, left: undefined })).toEqual({
      top: 4,
      right: 10,
      bottom: 18,
      left: 10,
    });
    expect(mergePlotMargin({}, { right: 8 })).toEqual({ right: 8 });
  });

  it('mergePlotMargin 按真实编写键路径报告非法间距令牌（含被覆盖的 default/x/y）', () => {
    const invalidToken = '$spacing.missing' as unknown as IRSpacingScalar;
    expect(() => mergePlotMargin(invalidToken, undefined)).toThrow(/padding/);
    expect(() => mergePlotMargin({ x: invalidToken, left: 4 }, undefined)).toThrow(/padding\.x/);
    expect(() => mergePlotMargin({ y: invalidToken, top: 4 }, undefined)).toThrow(/padding\.y/);
    expect(() => mergePlotMargin({ default: invalidToken, top: 4 }, undefined)).toThrow(/padding\.default/);
    expect(() => mergePlotMargin({ bottom: invalidToken }, undefined)).toThrow(/padding\.bottom/);
  });

  it('resolveArrangementGap 让排列局部 gap（含显式 0）覆盖 view.gap，缺省为 0', () => {
    expect(resolveArrangementGap(undefined, undefined)).toBe(0);
    expect(resolveArrangementGap(16, undefined)).toBe(16);
    expect(resolveArrangementGap(16, { gap: 8 })).toBe(8);
    expect(resolveArrangementGap(16, { gap: 0 })).toBe(0);
  });

  it('withAxisGapOffsets 按维度与标准化默认刻度侧分组累加偏移', () => {
    const guides: Array<IRPlotGuide> = [
      { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 0 } },
      { type: 'axis', dimension: 'y', placement: { kind: 'origin', origin: 0 } },
      { type: 'axis', dimension: 'x', placement: { kind: 'origin', origin: 0, tickSide: 'bottom', offset: 3 } },
      { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'left' } },
      { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'left', offset: 2 } },
    ];

    expect(withAxisGapOffsets(guides, 0)).toBe(guides);
    expect(withAxisGapOffsets(guides, undefined)).toBe(guides);

    const shifted = withAxisGapOffsets(guides, 12);

    expect(shifted[0]).toEqual(guides[0]);
    expect(shifted[1]).toEqual(guides[1]);
    expect(shifted[2]).toMatchObject({ placement: { kind: 'origin', origin: 0, tickSide: 'bottom', offset: 15 } });
    expect(shifted[3]).toEqual(guides[3]);
    expect(shifted[4]).toMatchObject({ placement: { kind: 'edge', edge: 'left', offset: 14 } });
  });
});
