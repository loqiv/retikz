import { resolveCoreProviderDependencies } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { trackLayoutProvider } from '@retikz/layout';
import { describe, expect, it } from 'vitest';

import { createLegend, legendProvider } from '../../src/presentation';
import {
  LegendArtifactSchema,
  LegendItemsArtifactSchema,
  LegendRampArtifactSchema,
} from '../../src/presentation/legend/schema';
import { circleProvider, createCircle } from '../../src/shape';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

const rect = { x: 0, y: 0, width: 10, height: 8 } as const;
const placed = { allocationBounds: rect, visualBounds: rect, slotBounds: rect, translation: { x: 0, y: 0 } } as const;
const container = { allocationBounds: rect, contentBounds: rect } as const;
const itemsArtifact = { kind: 'items', container, title: null, bodyBounds: null, items: [] } as const;

describe('Legend 产物 Schema 与 paintOnly 抑制契约', () => {
  it('items 产物保留项目标识、拒绝重复 key 与不连续 sourceIndex', () => {
    expect(LegendArtifactSchema.parse(itemsArtifact)).toEqual(itemsArtifact);

    const item = { key: 'item', sourceIndex: 0 } as const;
    expect(LegendItemsArtifactSchema.parse({ ...itemsArtifact, bodyBounds: rect, items: [item] }).items[0]?.key).toBe(
      'item',
    );
    expect(
      LegendItemsArtifactSchema.safeParse({
        ...itemsArtifact,
        bodyBounds: rect,
        items: [item, { ...item, sourceIndex: 1 }],
      }).success,
    ).toBe(false);
    expect(
      LegendItemsArtifactSchema.safeParse({
        ...itemsArtifact,
        bodyBounds: rect,
        items: [{ ...item, sourceIndex: 1 }],
      }).success,
    ).toBe(false);
  });

  it('ramp 产物解析锚点与刻度标识，拒绝重复刻度 key 与不连续 sourceIndex', () => {
    const ramp = {
      kind: 'ramp',
      container,
      title: null,
      bodyBounds: rect,
      sample: placed,
      ticks: [
        { key: 'low', sourceIndex: 0, anchor: { x: 0, y: 8 }, label: null },
        { key: 'high', sourceIndex: 1, anchor: { x: 10, y: 8 }, label: placed },
      ],
    } as const;
    expect(LegendArtifactSchema.parse(ramp)).toEqual(ramp);

    const tick = { key: 'tick', sourceIndex: 0, anchor: { x: 0, y: 8 }, label: null } as const;
    expect(LegendRampArtifactSchema.safeParse({ ...ramp, ticks: [tick, { ...tick, sourceIndex: 1 }] }).success).toBe(
      false,
    );
    expect(LegendRampArtifactSchema.safeParse({ ...ramp, ticks: [{ ...tick, sourceIndex: 1 }] }).success).toBe(false);
  });

  it('paintOnly 祖先 Scope 下开启产物收集时，items 与 ramp 图例均不产出 artifact', () => {
    const providers = [legendProvider, trackLayoutProvider, circleProvider, pathClipProvider];
    const baseOptions = resolveCoreProviderDependencies({
      contributions: [{ roots: providers.map(provider => provider.key), providers }],
    });

    const itemsLegend = createLegend({
      content: {
        kind: 'items',
        items: [
          {
            key: 'series-a',
            sample: createCircle({ center: [0, 0], radius: 4 }),
            label: { type: 'node', position: [0, 0], text: 'Series A' },
          },
        ],
      },
    });
    const rampLegend = createLegend({
      content: {
        kind: 'ramp',
        sample: {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [80, 0] },
            { type: 'step', kind: 'line', to: [80, 10] },
            { type: 'step', kind: 'line', to: [0, 10] },
            { type: 'step', kind: 'cycle' },
          ],
        },
        ticks: [{ key: 'min', offset: 0, label: { type: 'node', position: [0, 0], text: '0' } }],
      },
    });

    for (const legend of [itemsLegend, rampLegend]) {
      const normal = compileTestResultWithArtifacts({ type: 'scene', version: 1, children: [legend] }, baseOptions);
      expect(normal.artifacts.some(artifact => artifact.namespace === 'standard' && artifact.type === 'legend')).toBe(
        true,
      );

      const paintOnly = compileTestResultWithArtifacts(
        { type: 'scene', version: 1, children: [{ type: 'scope', paintOnly: true, children: [legend] }] },
        baseOptions,
      );
      expect(paintOnly.artifacts).toEqual([]);
    }
  });
});
