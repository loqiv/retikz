import { resolveCoreProviderDependencies } from '@retikz/core';
import type { IRScene, ScenePrimitive } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { flexLayoutProvider, gridLayoutProvider, trackLayoutProvider } from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { createBlock, createBlockField, blockProviders } from '../src/block';
import { arrayProvider, createArray } from '../src/collection';
import {
  createGrid,
  createLegend,
  createSurface,
  gridProvider,
  legendProvider,
  surfaceProvider,
} from '../src/presentation';
import { createCircle, circleProvider } from '../src/shape';

const providers = [
  circleProvider,
  gridProvider,
  legendProvider,
  trackLayoutProvider,
  arrayProvider,
  ...blockProviders,
  surfaceProvider,
  flexLayoutProvider,
  gridLayoutProvider,
  pathClipProvider,
];
const definitions = resolveCoreProviderDependencies({
  contributions: [{ roots: providers.map(p => p.key), providers }],
});
const leaves = (items: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  items.flatMap(p => (p.type === 'group' ? leaves(p.children) : [p]));

const families = ['circle', 'grid', 'array', 'block', 'legend', 'surface'] as const;

function author(family: (typeof families)[number], values: Array<string>): IRScene['children'] {
  switch (family) {
    case 'circle':
      return values.map((id, i) => createCircle({ id, center: [i * 12, 0], radius: 5 }));
    case 'grid': {
      const span = values.length * 10;
      return [createGrid({ bounds: { start: [0, 0], end: [span, span] }, line: { spacing: 10 } })];
    }
    case 'array':
      return [createArray({ namespace: 'standard', type: 'array', id: 'row', cellIdMode: 'index', items: values })];
    case 'block':
      return [createBlock({ id: 'card', children: values.map(value => createBlockField({ value })) })];
    case 'legend':
      return [
        createLegend({
          content: {
            kind: 'items',
            items: values.map(value => ({
              key: value,
              sample: createCircle({ id: value, center: [0, 0], radius: 3 }),
              label: { type: 'node', position: [0, 0], text: value },
            })),
          },
        }),
      ];
    case 'surface':
      return values.map(value =>
        createSurface({
          namespace: 'standard',
          type: 'surface',
          id: value,
          padding: 2,
          background: { fill: 'white' },
          border: { stroke: 'blue' },
          child: { type: 'node', position: [0, 0], text: value },
        }),
      );
  }
}

// 同一个输入重复首次挂载，不复用上一轮的协调器、布局结果或产物。
for (const count of [8, 64]) {
  for (const family of families) {
    defineBenchmark(
      {
        id: 'mount/' + family + '/n=' + count,
        dimensions: ['首次 mount', family, count + (family === 'grid' ? ' 格/轴' : ' 项')],
      },
      () => {
        const values = Array.from({ length: count }, (_, i) => 'v' + i);
        const source: IRScene = {
          type: 'scene',
          version: 1,
          children: author(family, values),
        };
        const warnings: Array<string> = [];
        const fresh = () => new SceneReconciler({ ...definitions, padding: 0, onWarn: w => warnings.push(w.code) });
        let session: ReturnType<typeof fresh>;
        return {
          beforeEach: () => {
            warnings.length = 0;
            session = fresh();
          },
          run: () => session.mount(source),
          afterEach: () => {
            session.dispose();
            expect(warnings).toEqual([]);
          },
          verify: output => {
            const primitives = leaves(output.compilation.result.scene.primitives);
            const paths = primitives.filter(p => p.type === 'path');
            if (family === 'circle') expect(paths.map(p => p.id)).toEqual(values);
            else if (family === 'grid') expect(paths).toHaveLength(2 * (count + 1));
            else {
              if (family === 'legend') expect(paths.filter(p => p.id !== undefined).map(p => p.id)).toEqual(values);
              if (family === 'surface') expect(paths.length).toBeGreaterThanOrEqual(2 * count);
              expect(primitives.flatMap(p => (p.type === 'text' ? p.lines.map(line => line.text) : []))).toEqual(
                values,
              );
            }
          },
        };
      },
    );
  }
}
