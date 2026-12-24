import { describe, expect, it } from 'vitest';

import { channelField, defineChannel } from '../../../src/contract';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import { MarkSchema, PlotSchema } from '../../../src/schemas';
import { measureLabel } from '../../helpers/text-measurement';

const makeBareIntensityChannel = (delivered: { value?: number }) =>
  defineChannel<number>({
    channel: 'bareIntensity',
    output: { outputKind: 'number', range: [0, 1] },
    resolve: (_ctx, binding) => {
      const field = channelField(binding);
      return { resolver: row => (typeof row[field] === 'number' ? row[field] : undefined) };
    },
    deliver: {
      node: (_node, value) => {
        delivered.value = value;
      },
    },
  });

const specWithChannel = (channel: string) =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    coordinate: { type: 'cartesian2D', x: 'cat', y: 'val' },
    scales: [
      { type: 'band', name: 'cat' },
      { type: 'linear', name: 'val' },
    ],
    marks: [
      {
        type: 'point',
        encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } }, channels: { [channel]: 'intensity' } },
      },
    ],
  });

describe('封闭标记词汇和通道扩展', () => {
  it('拒绝 JSON 边界处的未知标记类型', () => {
    expect(MarkSchema.safeParse({ type: 'dot', encodings: { position: { x: { field: 'a' } } } }).success).toBe(false);
    expect(PlotSchema.safeParse({ ...specWithChannel('bareIntensity'), marks: [{ type: 'dot' }] }).success).toBe(false);
  });

  it('拒绝内置标记上未注册的通道', () => {
    expect(
      () =>
        lowerPlotWithDataArtifact(
          specWithChannel('ghost'),
          { d: [{ cat: 'A', val: 3, intensity: 0.75 }] },
          { textMeasurer: measureLabel },
        ).child,
    ).toThrow(/channel "ghost" is not registered/);
  });

  it('在内置标记上提供已注册的扩展通道', () => {
    const delivered: { value?: number } = {};
    lowerPlotWithDataArtifact(
      specWithChannel('bareIntensity'),
      { d: [{ cat: 'A', val: 3, intensity: 0.75 }] },
      {
        definitions: { channels: [makeBareIntensityChannel(delivered)] },
        textMeasurer: measureLabel,
      },
    );
    expect(delivered.value).toBe(0.75);
  });
});
