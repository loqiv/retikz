import type { IRNode, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const expandOf = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { layout: { width: 480, height: 300 }, textMeasurer: measureLabel })
    .child as IRScope;

describe('resolveRoleOrder — 同角色分类顺序解析与优先级', () => {
  it('显式比例尺 domain 优先于字段 order', () => {
    const makeSpec = (order?: Array<string>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: {
          reference: 'd',
          model: [
            { name: 'cat', type: 'categorical', ...(order ? { order } : {}) },
            { name: 'val', type: 'continuous' },
          ],
        },
        scales: [
          { type: 'band', name: 'xv', domain: ['L', 'M', 'S'] },
          { type: 'linear', name: 'yv' },
        ],
        coordinate: { type: 'cartesian2D', x: 'xv', y: 'yv' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
      });
    const rows = {
      d: [
        { cat: 'S', val: 1 },
        { cat: 'M', val: 2 },
        { cat: 'L', val: 3 },
      ],
    };
    const xsOf = (spec: IRPlot) =>
      (expandOf(spec, rows).children[0] as IRScope).children.map(c => ((c as IRNode).position as [number, number])[0]);

    expect(xsOf(makeSpec(['S', 'M', 'L']))).toEqual(xsOf(makeSpec()));
  });

  it('接受等价显式类别顺序（含 -0 与 0 等价），拒绝同角色冲突顺序', () => {
    const equivalentPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: ['b', 'a'] },
          { name: 'cat2', type: 'categorical', order: ['b', 'a'] },
          { name: 'v', type: 'continuous' },
        ],
      },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'cat1' }, y: { field: 'v' } } } },
        { type: 'point', encodings: { position: { x: { field: 'cat2' }, y: { field: 'v' } } } },
      ],
    };
    const rows = [
      { cat1: 'a', cat2: 'a', v: 1 },
      { cat1: 'b', cat2: 'b', v: 2 },
    ];
    expect(() => expandOf(equivalentPlot, { d: rows })).not.toThrow();

    const zeroSignedPlot: IRPlot = {
      ...equivalentPlot,
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: [-0, 1] },
          { name: 'cat2', type: 'categorical', order: [0, 1] },
          { name: 'v', type: 'continuous' },
        ],
      },
    };
    expect(() =>
      expandOf(zeroSignedPlot, {
        d: [
          { cat1: 0, cat2: 0, v: 1 },
          { cat1: 1, cat2: 1, v: 2 },
        ],
      }),
    ).not.toThrow();

    const conflictingArrayPlot: IRPlot = {
      ...equivalentPlot,
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: ['b', 'a'] },
          { name: 'cat2', type: 'categorical', order: ['a', 'b'] },
          { name: 'v', type: 'continuous' },
        ],
      },
    };
    expect(() => expandOf(conflictingArrayPlot, { d: rows })).toThrow(/conflicting orders/);

    const conflictingEnumPlot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'a', type: 'categorical', order: 'ascending' },
          { name: 'b', type: 'categorical', order: 'descending' },
          { name: 'val', type: 'continuous' },
        ],
      },
      scales: [{ type: 'linear', name: 'yv' }],
      coordinate: { type: 'cartesian2D', y: 'yv' },
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'a' }, y: { field: 'val' } } } },
        { type: 'point', encodings: { position: { x: { field: 'b' }, y: { field: 'val' } } } },
      ],
    });
    expect(() => expandOf(conflictingEnumPlot, { d: [{ a: 'x', b: 'p', val: 1 }] })).toThrow();
  });
});
