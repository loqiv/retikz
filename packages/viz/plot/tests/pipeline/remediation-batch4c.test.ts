import type { IRNode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { IRPlot } from '../../src';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { measureLabel } from '../helpers/text-measurement';

const collectNodes = (child: unknown): Array<IRNode> => {
  if (typeof child !== 'object' || child === null) return [];
  const node = child as { type?: string; children?: Array<unknown> };
  if (node.type === 'node') return [node as IRNode];
  if (node.type === 'scope' && Array.isArray(node.children)) {
    return node.children.flatMap(collectNodes);
  }
  return [];
};

describe('Batch 4c remediation (P-068, P-047)', () => {
  it('P-068: cartesian1D respects explicit continuous range and supports mark domainPadding', () => {
    const explicitRangePlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian1D', x: 'x' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10], range: [20, 120] }],
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' } } },
          properties: { autoPadding: false, size: 4 },
        },
      ],
    };
    const loweredRange = lowerPlotWithDataArtifact(
      explicitRangePlot,
      { d: [{ x: 0 }, { x: 10 }] },
      { layout: { width: 400, height: 100 }, textMeasurer: measureLabel },
    );
    const rangePositions = collectNodes(loweredRange.child).map(node => (node.position as [number, number])[0]);
    expect(rangePositions[1] - rangePositions[0]).toBeCloseTo(100, 4);

    const paddedPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian1D', x: 'x' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10], domainPadding: { kind: 'mark', marks: ['pts'] } }],
      marks: [
        {
          type: 'point',
          id: 'pts',
          encodings: { position: { x: { field: 'x' } } },
          properties: { size: 10 },
        },
      ],
    };
    const loweredPadded = lowerPlotWithDataArtifact(
      paddedPlot,
      { d: [{ x: 0 }, { x: 10 }] },
      { layout: { width: 200, height: 80 }, textMeasurer: measureLabel },
    );
    const paddedPositions = collectNodes(loweredPadded.child).map(node => (node.position as [number, number])[0]);
    expect(paddedPositions[0]).toBeGreaterThanOrEqual(9.9);
    expect(paddedPositions[1]).toBeLessThanOrEqual(190.1);
  });

  it('P-068: polar1D supports mark domainPadding on open arcs and skips cyclic full circles', () => {
    const openArcPlot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar1D', angle: 'a', startAngle: 0, endAngle: 180 },
      scales: [{ type: 'linear', name: 'a', domain: [0, 10], domainPadding: { kind: 'mark', marks: ['pts'] } }],
      marks: [
        {
          type: 'point',
          id: 'pts',
          encodings: { position: { x: { field: 'a' } } },
          properties: { size: 8 },
        },
      ],
    };
    const loweredOpen = lowerPlotWithDataArtifact(
      openArcPlot,
      { d: [{ a: 0 }, { a: 10 }] },
      { layout: { width: 200, height: 200 }, textMeasurer: measureLabel },
    );
    expect(collectNodes(loweredOpen.child)).toHaveLength(2);

    const fullCirclePlot: IRPlot = {
      ...openArcPlot,
      coordinate: { type: 'polar1D', angle: 'a', startAngle: 0, endAngle: 360 },
    };
    const loweredFull = lowerPlotWithDataArtifact(
      fullCirclePlot,
      { d: [{ a: 0 }, { a: 10 }] },
      { layout: { width: 200, height: 200 }, textMeasurer: measureLabel },
    );
    expect(collectNodes(loweredFull.child)).toHaveLength(2);
  });

  it('P-047: resolveRoleOrder accepts equivalent explicit category orders and rejects conflicting orders', () => {
    const plot: IRPlot = {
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

    expect(() =>
      lowerPlotWithDataArtifact(plot, { d: rows }, { layout: { width: 200, height: 120 }, textMeasurer: measureLabel }),
    ).not.toThrow();

    const conflictingPlot: IRPlot = {
      ...plot,
      data: {
        reference: 'd',
        model: [
          { name: 'cat1', type: 'categorical', order: ['b', 'a'] },
          { name: 'cat2', type: 'categorical', order: ['a', 'b'] },
          { name: 'v', type: 'continuous' },
        ],
      },
    };
    expect(() =>
      lowerPlotWithDataArtifact(
        conflictingPlot,
        { d: rows },
        { layout: { width: 200, height: 120 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/conflicting orders/);
  });
});
