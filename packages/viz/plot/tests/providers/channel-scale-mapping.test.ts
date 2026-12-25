import type { ScaleDefinition } from '@retikz/data';
import { createDataView, defineScale, resolveScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import { MARK_REGISTRY, resolveChannelRegistry, resolvePlotScaleRegistry } from '../../src/providers';
import { createChannelMappingCapabilities, resolveMarkChannelResolution } from '../../src/resolve/channel';
import { resolveAttributeMapping } from '../../src/resolve/scale';
import type { IRPlot, IRPlotChannel, IRPlotScaleOperation } from '../../src/schemas';

const registry = resolveChannelRegistry();
const rows = [{ value: 10 }, { value: 30 }, { value: 80 }];
const model = [{ name: 'value', type: 'continuous' as const }];

const resolveChannelOf = (
  channelName: 'shape' | 'dashed' | 'size' | 'opacity' | 'rotate',
  binding: IRPlotChannel,
  scales: Array<IRPlotScaleOperation>,
  definitions: Array<ScaleDefinition> = [],
) => {
  const plot: IRPlot = {
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'rows' },
    scales,
    coordinate: { type: 'cartesian-2d', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: { [channelName]: binding },
      },
    ],
  };
  return resolveMarkChannelResolution(plot.marks[0], {
    plot,
    rows,
    model,
    registries: { channels: registry, marks: MARK_REGISTRY },
    defaultColor: '#000000',
    resolveScaleMapping: (operation, context = {}) =>
      resolveAttributeMapping(operation, context, { registry: resolvePlotScaleRegistry(definitions) }),
    resolveChannelScale: () => {
      throw new Error('unused color consumer');
    },
    resolveCategoryDomain: () => [],
    resolveColorScheme: () => () => '#000000',
  });
};

describe('通道消费数学比例尺', () => {
  it('形状使用分档结果，允许 Core 的开放形状名', () => {
    const result = resolveChannelOf('shape', { field: 'value', scale: 'shapes' }, [
      { type: 'threshold', name: 'shapes', breakpoints: [30, 70], range: ['circle', 'ellipse', 'custom-shape'] },
    ]);
    const evaluate = result.channels.values?.shape;
    expect(rows.map(row => evaluate?.(row))).toEqual(['circle', 'ellipse', 'custom-shape']);
  });

  it('直通属性不静默忽略显式比例尺', () => {
    expect(() =>
      resolveChannelOf('dashed', { field: 'value', scale: 'text' }, [
        { type: 'ordinal', name: 'text', range: ['a', 'b'] },
      ]),
    ).toThrow(/does not support scale mapping/);
  });

  it('尺寸分档与描述信息来自同一次映射，等于阈值进入下一档', () => {
    const result = resolveChannelOf('size', { field: 'value', scale: 'risk' }, [
      { type: 'threshold', name: 'risk', breakpoints: [30, 70], range: [4, 8, 12] },
    ]);
    const evaluate = result.channels.values?.size;
    expect(rows.map(row => evaluate?.(row))).toEqual([4, 8, 12]);
    const descriptor = result.channels.descriptors?.find(item => item.channel === 'size');
    expect(descriptor && !('colorScale' in descriptor) ? descriptor.mapping?.thresholds : undefined).toEqual([30, 70]);
    expect(descriptor && !('colorScale' in descriptor) ? descriptor.range : undefined).toEqual([4, 8, 12]);
  });

  it('已有数值通道直接使用 Data 自定义定义，无需新的通道', () => {
    const custom = defineScale({
      kind: 'custom-number',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: context => resolveScale({ kind: 'linear', domain: [0, 100], range: [0, 1] }, context),
    });
    const result = resolveChannelOf(
      'opacity',
      { field: 'value', scale: 'confidence' },
      [{ type: 'custom-number', name: 'confidence' }],
      [custom],
    );
    expect(result.channels.values?.opacity?.({ value: 30 })).toBeCloseTo(0.3);
    const descriptor = result.channels.descriptors?.find(item => item.channel === 'opacity');
    expect(descriptor && !('colorScale' in descriptor) ? descriptor.mapping?.map(30) : undefined).toBeCloseTo(0.3);
  });

  it('透明度拒绝越界输出，未声明映射的原始数值仍直通', () => {
    expect(() =>
      resolveChannelOf('opacity', { field: 'value', scale: 'bad' }, [{ type: 'linear', name: 'bad', range: [0, 2] }]),
    ).toThrow(/out-of-range/);

    const mapping = createChannelMappingCapabilities({
      channel: 'rotate',
      field: 'value',
      fieldType: 'continuous',
      fieldOrder: undefined,
      scale: undefined,
      dataView: createDataView(rows, model),
      resolveScaleMapping: (operation, context = {}) =>
        resolveAttributeMapping(operation, context, { registry: resolvePlotScaleRegistry() }),
      resolveChannelScale: () => {
        throw new Error('unused');
      },
      resolveCategoryDomain: () => [],
      resolveColorScheme: () => () => '#000000',
      palette: undefined,
    });
    expect(mapping.numeric().evaluate({ value: 30 })).toBe(30);
    expect(() => mapping.attribute()).toThrow(/requires a bound scale or operation/);
    const customMapping = mapping.attribute({
      operation: { type: 'linear', name: 'custom', range: [0.3, 1], clamp: true },
      values: [0, 100],
    });
    expect(customMapping.map(50)).toBeCloseTo(0.65, 6);
  });
});
