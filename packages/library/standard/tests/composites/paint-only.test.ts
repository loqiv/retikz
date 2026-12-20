import { resolveCoreProviderDependencies } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { trackLayoutProvider } from '@retikz/layout';
import { describe, expect, it } from 'vitest';

import { createLegend, legendProvider } from '../../src/presentation';
import { circleProvider, createCircle } from '../../src/shape';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

const providers = [legendProvider, trackLayoutProvider, circleProvider, pathClipProvider];

const baseOptions = resolveCoreProviderDependencies({
  contributions: [{ roots: providers.map(provider => provider.key), providers }],
});

describe('Standard paintOnly 产物抑制', () => {
  it('paintOnly 祖先 Scope 下开启产物收集时，Legend (items 与 ramp) 均不产出 artifact', () => {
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
