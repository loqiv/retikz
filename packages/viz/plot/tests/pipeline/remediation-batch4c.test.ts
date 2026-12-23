import type { IRNode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { IRPlot } from '../../src';
import { defineNodeChannel, jitterPositionAdjustmentDefinition } from '../../src';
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
    const openNodes = collectNodes(loweredOpen.child);
    expect(openNodes).toHaveLength(2);
    // 开弧 [0, 180] 两端收缩：首点应从 0° 内移，末点应从 180° 内移（非共线于垂直直径）
    const openUnpadded = lowerPlotWithDataArtifact(
      {
        ...openArcPlot,
        scales: [{ type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 }],
      },
      { d: [{ a: 0 }, { a: 10 }] },
      { layout: { width: 200, height: 200 }, textMeasurer: measureLabel },
    );
    const unpaddedOpenNodes = collectNodes(openUnpadded.child);
    expect((openNodes[0].position as [number, number])[0]).not.toBeCloseTo(
      (unpaddedOpenNodes[0].position as [number, number])[0],
      2,
    );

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

  it('B4-01: encodings.label.rotate accepts keyword values (none/radial/tangent) and numeric angles', () => {
    const plot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { text: 'name', rotate: 'rot' },
          },
          properties: { label: { position: 'top' } },
        },
      ],
    };
    const lowered = lowerPlotWithDataArtifact(
      plot,
      {
        d: [
          { x: 1, y: 2, name: 'A', rot: 'tangent' },
          { x: 3, y: 4, name: 'B', rot: 'radial' },
          { x: 5, y: 6, name: 'C', rot: 'none' },
          { x: 7, y: 8, name: 'D', rot: 45 },
        ],
      },
      { layout: { width: 200, height: 120 }, textMeasurer: measureLabel },
    );
    const nodes = collectNodes(lowered.child);
    expect(nodes).toHaveLength(4);
    expect(nodes.map(node => (node.label as { rotate?: unknown } | undefined)?.rotate)).toEqual([
      'tangent',
      'radial',
      'none',
      45,
    ]);
  });

  it('B4-02: resolveRoleOrder treats -0 and 0 in explicit numeric category orders as equivalent', () => {
    const plot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'd',
        model: [
          { name: 'c1', type: 'categorical', order: [-0, 1] },
          { name: 'c2', type: 'categorical', order: [0, 1] },
          { name: 'v', type: 'continuous' },
        ],
      },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        { type: 'point', encodings: { position: { x: { field: 'c1' }, y: { field: 'v' } } } },
        { type: 'point', encodings: { position: { x: { field: 'c2' }, y: { field: 'v' } } } },
      ],
    };
    const rows = [
      { c1: 0, c2: 0, v: 1 },
      { c1: 1, c2: 1, v: 2 },
    ];
    expect(() =>
      lowerPlotWithDataArtifact(plot, { d: rows }, { layout: { width: 200, height: 120 }, textMeasurer: measureLabel }),
    ).not.toThrow();
  });

  it('B4-03: object shape palette entries are isolated across categories and datums', () => {
    const customSidesChannel = defineNodeChannel<number>({
      channel: 'customSides',
      output: { outputKind: 'number', range: [3, 12] },
      resolve: (_ctx, mark) => {
        const binding =
          mark.encodings !== undefined && 'customSides' in mark.encodings ? mark.encodings.customSides : undefined;
        if (typeof binding !== 'string') return undefined;
        return {
          resolver: row => (typeof row[binding] === 'number' ? row[binding] : undefined),
        };
      },
      deliver: (node, value) => {
        if (typeof node.shape === 'object' && 'params' in node.shape && node.shape.params) {
          (node.shape.params as Record<string, unknown>).sides = value;
        }
      },
    });
    const customShape = { type: 'polygon' as const, params: { sides: 5, rotate: 0 } };
    const plot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      defaultPlot: { palette: { shape: [customShape] } },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            shape: 'cat',
            customSides: 'sides',
          },
        },
      ],
    };
    const lowered = lowerPlotWithDataArtifact(
      plot,
      {
        d: [
          { x: 1, y: 2, cat: 'a', sides: 3 },
          { x: 5, y: 6, cat: 'b', sides: 7 },
        ],
      },
      {
        layout: { width: 200, height: 120 },
        textMeasurer: measureLabel,
        definitions: { channels: [customSidesChannel] },
      },
    );
    const nodes = collectNodes(lowered.child);
    expect(nodes).toHaveLength(2);
    const shape0 = nodes[0].shape;
    const shape1 = nodes[1].shape;
    expect(typeof shape0 === 'object' && 'params' in shape0 ? shape0.params?.sides : undefined).toBe(3);
    expect(typeof shape1 === 'object' && 'params' in shape1 ? shape1.params?.sides : undefined).toBe(7);
    expect(customShape.params.sides).toBe(5);
  });

  it('B4-04: jitterPositionAdjustmentDefinition singleton is frozen', () => {
    expect(Object.isFrozen(jitterPositionAdjustmentDefinition)).toBe(true);
    expect(Object.isFrozen(jitterPositionAdjustmentDefinition.containment)).toBe(true);
  });
});
