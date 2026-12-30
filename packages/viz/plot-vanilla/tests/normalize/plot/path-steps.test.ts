import { DrawWay } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { normalizePlot, normalizePlotLinkMark } from '../../../src';
import type { InputPlotLinkMark } from '../../../src';

describe('普通连接路径构造', () => {
  it('拒绝色带的箭头简写，而不是在下沉过程中丢失它', () => {
    expect(() =>
      normalizePlotLinkMark({
        way: [
          [0, 0],
          [100, 0],
        ],
        properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 8 } } },
        arrow: '->',
      }),
    ).toThrow(/Ribbon/);
  });
  it('标准化普通 Plot 标记上的方式，而不保留编写字段', () => {
    const plot = normalizePlot({
      data: { reference: 'data' },
      scales: [],
      coordinate: { type: 'cartesian2D' },
      marks: [
        {
          type: 'link',
          way: [
            [0, 0],
            [10, 20],
          ],
          arrow: { start: { length: 7, endpointOverlap: 0.5 }, end: { length: 7, endpointOverlap: 0.5 } },
        },
      ],
    });
    expect(plot.marks[0]).toMatchObject({
      type: 'link',
      encodings: {
        steps: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 20] },
        ],
      },
      properties: {
        arrow: { start: { length: 7, endpointOverlap: 0.5 }, end: { length: 7, endpointOverlap: 0.5 } },
      },
    });
    expect(plot.marks[0]).not.toHaveProperty('way');
    expect(plot.marks[0]).not.toHaveProperty('arrow');
  });

  it('拒绝构造步骤上的 projection 与 projectionOptions 属性', () => {
    expect(() =>
      normalizePlotLinkMark({
        way: [
          [0, 0],
          [1, 1],
        ],
        properties: { projection: 'screen' },
      }),
    ).toThrow(/projection/);
    expect(() =>
      normalizePlotLinkMark({
        way: [
          [0, 0],
          [1, 1],
        ],
        properties: { projectionOptions: { interpolation: 'chord' } },
      }),
    ).toThrow(/projectionOptions/);
  });

  it('保留相对简写和完整源步骤', () => {
    const normalizedWay = normalizePlotLinkMark({
      way: ['A', '++2,3', { type: DrawWay.Relative, position: [4, 5] }, { horizontalTo: 'B' }],
    });
    expect('steps' in normalizedWay.encodings ? normalizedWay.encodings.steps : undefined).toEqual([
      { kind: 'move', to: { id: 'A' } },
      { kind: 'line', to: { relativeAccumulate: [2, 3] } },
      { kind: 'line', to: { relative: [4, 5] } },
      { kind: 'axis-line', axis: 'horizontal', to: { id: 'B' } },
    ]);
    const source: InputPlotLinkMark = {
      encodings: {
        steps: [
          { kind: 'move' as const, to: [0, 0] as [number, number] },
          { kind: 'smooth' as const, points: [[10, 20] as [number, number]] },
        ],
      },
    };
    expect(normalizePlotLinkMark(source)).toEqual(source);
  });

  it('拒绝单轴目标的相对偏移，同时保留 Plot 错误和底层原因', () => {
    expect(() => normalizePlotLinkMark({ way: ['A', { verticalTo: '+2,3' }] })).toThrow(
      expect.objectContaining({ code: 'PLOT_VANILLA_ERROR', cause: expect.any(Error) }),
    );
  });
});
