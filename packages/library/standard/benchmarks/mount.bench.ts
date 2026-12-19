import { resolveCoreProviderDependencies } from '@retikz/core';
import type { IRScene, ScenePrimitive } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { flexLayoutProvider, gridLayoutProvider, trackLayoutProvider } from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import {
  blockProviders,
  codeEntityProviderContribution,
  createBlock,
  createBlockField,
  createClassBlock,
} from '../src/block';
import {
  arrayProvider,
  chainProvider,
  createArray,
  createChain,
  createMatrix,
  createTree,
  matrixProvider,
  treeProvider,
} from '../src/collection';
import type { IRTreeItem } from '../src/collection';
import {
  axesProvider,
  createAxes,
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
  axesProvider,
  gridProvider,
  legendProvider,
  trackLayoutProvider,
  arrayProvider,
  matrixProvider,
  chainProvider,
  treeProvider,
  ...blockProviders,
  surfaceProvider,
  flexLayoutProvider,
  gridLayoutProvider,
  pathClipProvider,
];
const definitions = resolveCoreProviderDependencies({
  contributions: [{ roots: providers.map(p => p.key), providers }, codeEntityProviderContribution],
});
const leaves = (items: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  items.flatMap(p => (p.type === 'group' ? leaves(p.children) : [p]));

const families = [
  'circle',
  'grid',
  'axes',
  'array',
  'matrix',
  'chain',
  'tree',
  'block',
  'codeEntity',
  'legend',
  'surface',
] as const;

/** 构造包含指定总节点数的平衡二叉树输入 */
const buildBalancedTree = (
  values: ReadonlyArray<string>,
  index = 0,
): { content: string; children?: Array<IRTreeItem> } => {
  const left = index * 2 + 1;
  const right = index * 2 + 2;
  const children: Array<IRTreeItem> = [];
  if (left < values.length) children.push(buildBalancedTree(values, left));
  if (right < values.length) children.push(buildBalancedTree(values, right));
  return children.length === 0 ? { content: values[index] } : { content: values[index], children };
};

function author(family: (typeof families)[number], values: Array<string>): IRScene['children'] {
  switch (family) {
    case 'circle':
      return values.map((id, i) => createCircle({ id, center: [i * 12, 0], radius: 5 }));
    case 'grid': {
      const span = values.length * 10;
      return [createGrid({ bounds: { start: [0, 0], end: [span, span] }, line: { spacing: 10 } })];
    }
    case 'axes': {
      const span = values.length * 10;
      return [
        createAxes({
          origin: { position: [0, 0], label: '0' },
          x: {
            extent: { negative: 0, positive: span },
            ticks: { source: { kind: 'spacing', spacing: 10 }, endpointGap: 0 },
          },
          y: {
            extent: { negative: 0, positive: span },
            ticks: { source: { kind: 'spacing', spacing: 10 }, endpointGap: 0 },
          },
        }),
      ];
    }
    case 'array':
      return [createArray({ namespace: 'standard', type: 'array', id: 'row', cellIdMode: 'index', items: values })];
    case 'matrix': {
      let cols = Math.ceil(Math.sqrt(values.length));
      while (values.length % cols !== 0) cols += 1;
      const rows = Array.from({ length: values.length / cols }, (_, row) => values.slice(row * cols, (row + 1) * cols));
      return [createMatrix({ namespace: 'standard', type: 'matrix', index: true, items: rows })];
    }
    case 'chain': {
      const mid = Math.floor(values.length / 2);
      return [
        createChain({
          namespace: 'standard',
          type: 'chain',
          items: [
            values[0],
            {
              kind: 'parallel',
              branches: [{ items: values.slice(1, mid) }, { items: values.slice(mid, -1) }],
            },
            values[values.length - 1],
          ],
        }),
      ];
    }
    case 'tree':
      return [createTree({ namespace: 'standard', type: 'tree', root: buildBalancedTree(values) })];
    case 'block':
      return [createBlock({ id: 'card', children: values.map(value => createBlockField({ value })) })];
    case 'codeEntity': {
      const half = Math.floor(values.length / 2);
      return [
        createClassBlock({
          name: 'Repository',
          attributes: values.slice(0, half).map(name => ({ name, type: 'string' })),
          methods: values.slice(half).map(name => ({ name, returns: 'void' })),
        }),
      ];
    }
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
        dimensions: ['首次 mount', family, count + (family === 'grid' || family === 'axes' ? ' 格/轴' : ' 项')],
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
            const texts = primitives.flatMap(p => (p.type === 'text' ? p.lines.map(line => line.text) : []));
            if (family === 'circle') expect(paths.map(p => p.id)).toEqual(values);
            else if (family === 'grid') expect(paths).toHaveLength(2 * (count + 1));
            else if (family === 'axes') {
              expect(paths.length).toBeGreaterThanOrEqual(2 * count);
              expect(texts).toContain('0');
              expect(texts).toContain('x');
              expect(texts).toContain('y');
            } else if (family === 'matrix' || family === 'codeEntity') {
              for (const value of values) expect(texts).toContain(value);
            } else if (family === 'tree') {
              expect(paths.length).toBeGreaterThanOrEqual(count - 1);
              expect(texts).toHaveLength(count);
            } else {
              if (family === 'chain') expect(paths.length).toBeGreaterThan(2 * count);
              if (family === 'legend') expect(paths.filter(p => p.id !== undefined).map(p => p.id)).toEqual(values);
              if (family === 'surface') expect(paths.length).toBeGreaterThanOrEqual(2 * count);
              expect(texts).toEqual(values);
            }
          },
        };
      },
    );
  }
}
