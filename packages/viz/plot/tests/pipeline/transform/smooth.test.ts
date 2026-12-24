import { collectDataTransformFields, resolveDataTransformRegistry, DataTransformSchema } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import { collectSourceFieldSets } from '../../../src/pipeline/source-fields';
import { PlotSchema } from '../../../src/schemas/plot';

const smoothOperation = (operation: unknown) => DataTransformSchema.parse(operation);

describe('平滑变换行为（契约）', () => {
  it('报告输入和输出字段以进行严格的模型收集', () => {
    const { inputFields, derivedOutputs } = collectDataTransformFields(
      smoothOperation({
        kind: 'smooth',
        params: {
          x: 'time',
          y: 'value',
          groupBy: ['series'],
          xAs: 'trendX',
          yAs: 'trendY',
        },
      }),
      resolveDataTransformRegistry(),
    );

    expect([...inputFields].sort()).toEqual(['series', 'time', 'value']);
    expect([...derivedOutputs].sort()).toEqual(['trendX', 'trendY']);
  });

  it('严格模型接受平滑输出字段作为派生字段', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: {
        reference: 'samples',
        model: [
          { name: 'series', type: 'categorical' },
          { name: 'time', type: 'continuous' },
          { name: 'value', type: 'continuous' },
        ],
      },
      transform: [
        {
          operation: {
            kind: 'smooth',
            params: { x: 'time', y: 'value', groupBy: ['series'], xAs: 'trendX', yAs: 'trendY' },
          },
        },
      ],
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            series: 'series',
            order: 'trendX',
            position: { x: { field: 'trendX' }, y: { field: 'trendY' } },
          },
        },
      ],
    });

    expect([...collectSourceFieldSets(spec, resolveDataTransformRegistry()).sourceFields].sort()).toEqual([
      'series',
      'time',
      'value',
    ]);
  });
});
