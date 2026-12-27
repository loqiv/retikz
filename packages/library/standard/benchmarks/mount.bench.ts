import { resolveCoreProviderDependencies } from '@retikz/core';
import type { IRScene, ScenePrimitive } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { flexLayoutProvider, gridLayoutProvider, trackLayoutProvider } from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import {
  blockProviders,
  codeEntityProviderContribution,
  createBlock,
  createBlockContent,
  createBlockField,
  createBlockHeader,
  createBlockSection,
  createBlockTitle,
  createClassBlock,
} from '@retikz/standard/block';
import {
  arrayProvider,
  chainProvider,
  createArray,
  createChain,
  createMatrix,
  createTree,
  mapProvider,
  matrixProvider,
  treeProvider,
} from '@retikz/standard/collection';
import type { IRTreeItem } from '@retikz/standard/collection';
import {
  axesProvider,
  createAxes,
  createGrid,
  createLegend,
  createSurface,
  gridProvider,
  legendProvider,
  surfaceProvider,
} from '@retikz/standard/presentation';
import { circleProvider, createCircle } from '@retikz/standard/shape';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

const providers = [
  circleProvider,
  axesProvider,
  gridProvider,
  legendProvider,
  trackLayoutProvider,
  arrayProvider,
  mapProvider,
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
const clippedGroupCount = (items: ReadonlyArray<ScenePrimitive>): number =>
  items.reduce(
    (sum, p) => (p.type === 'group' ? sum + (p.clipRef !== undefined ? 1 : 0) + clippedGroupCount(p.children) : sum),
    0,
  );

const families = [
  'circle',
  'surface',
  'grid',
  'axes',
  'array',
  'array-data',
  'matrix',
  'chain',
  'tree',
  'block',
  'codeEntity',
  'legend',
  'legend-wrap',
  'legend-ramp',
] as const;

type Family = (typeof families)[number];

/** 区分多实体批处理调度与单实体内部规模扩容 */
const isMultiEntity = (family: Family): boolean => family === 'circle' || family === 'surface';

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

function author(family: Family, values: Array<string>): IRScene['children'] {
  switch (family) {
    case 'circle':
      return values.map((id, i) => createCircle({ id, center: [i * 12, 0], radius: 5 }));
    case 'surface':
      return values.map(value =>
        createSurface({
          id: value,
          padding: 4,
          cornerRadius: 6,
          overflow: 'clip',
          background: { fill: 'white' },
          border: { stroke: 'blue' },
          child: { type: 'node', position: [0, 0], text: value },
        }),
      );
    case 'grid': {
      const span = values.length * 10;
      return [createGrid({ bounds: { start: [0, 0], end: [span, span] }, line: { spacing: 10, major: { every: 4 } } })];
    }
    case 'axes': {
      const span = values.length * 10;
      const entries = values.map((text, i) => ({ value: (i + 1) * 10, text }));
      return [
        createAxes({
          origin: { position: [0, 0], label: '0' },
          x: {
            extent: { negative: 0, positive: span },
            grid: { spacing: 10 },
            ticks: {
              source: { kind: 'spacing', spacing: 10, extent: 'positive' },
              endpointGap: 0,
              labels: { entries },
            },
          },
          y: {
            extent: { negative: 0, positive: span },
            grid: { spacing: 10 },
            ticks: {
              source: { kind: 'spacing', spacing: 10, extent: 'positive' },
              endpointGap: 0,
              labels: { entries },
            },
          },
        }),
      ];
    }
    case 'array':
      return [createArray({ id: 'row', cellIdMode: 'index', items: values })];
    case 'array-data': {
      const pairs = Array.from({ length: values.length / 2 }, (_, i) => ({
        a: values[i * 2],
        b: values[i * 2 + 1],
      }));
      return [createArray({ data: pairs, dataExpand: true })];
    }
    case 'matrix': {
      let cols = Math.ceil(Math.sqrt(values.length));
      while (values.length % cols !== 0) cols += 1;
      const rows = Array.from({ length: values.length / cols }, (_, row) => values.slice(row * cols, (row + 1) * cols));
      return [createMatrix({ index: true, items: rows })];
    }
    case 'chain': {
      const mid = Math.floor(values.length / 2);
      return [
        createChain({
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
      return [createTree({ root: buildBalancedTree(values) })];
    case 'block':
      return [
        createBlock({
          id: 'card',
          size: { x: { kind: 'fixed', value: 240 } },
          children: [
            createBlockHeader({ children: [createBlockTitle({ text: 'Card' })] }),
            createBlockContent({
              children: [
                createBlockSection({
                  title: 'Fields',
                  children: values.map(value => createBlockField({ label: 'k_' + value, value })),
                }),
              ],
            }),
          ],
        }),
      ];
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
    case 'legend-wrap':
      return [
        createLegend({
          size: { x: { kind: 'fixed', value: 220 } },
          content: {
            kind: 'items',
            direction: 'horizontal',
            wrap: 'wrap',
            items: values.map(value => ({
              key: value,
              sample: createCircle({ id: value, center: [0, 0], radius: 3 }),
              label: { type: 'node', position: [0, 0], text: value },
            })),
          },
        }),
      ];
    case 'legend-ramp':
      return [
        createLegend({
          content: {
            kind: 'ramp',
            direction: 'horizontal',
            sample: {
              type: 'path',
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [240, 0] },
                { type: 'step', kind: 'line', to: [240, 12] },
                { type: 'step', kind: 'line', to: [0, 12] },
                { type: 'step', kind: 'cycle' },
              ],
            },
            ticks: values.map((value, i) => ({
              key: value,
              offset: i / (values.length - 1),
              label: { type: 'node', position: [0, 0], text: value },
            })),
          },
        }),
      ];
  }
}

// 同一输入重复首次挂载，每轮重建协调器，不复用上一轮的布局结果或产物。
for (const count of [8, 64]) {
  for (const family of families) {
    const unit = family === 'grid' || family === 'axes' ? ' 格/轴' : isMultiEntity(family) ? ' 实例' : ' 项';
    defineBenchmark(
      {
        id: 'mount/' + family + '/n=' + count,
        dimensions: [
          isMultiEntity(family) ? '首次 mount（多实体）' : '首次 mount（单实体）',
          family,
          family === 'array-data' ? count / 2 + ' 条记录 / ' + count + ' 个叶值' : count + unit,
        ],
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
        let session: ReturnType<typeof fresh> | undefined;
        return {
          beforeEach: () => {
            session = fresh();
          },
          run: () => session!.mount(source),
          afterEach: () => {
            session?.dispose();
            session = undefined;
          },
          dispose: () => {
            session?.dispose();
            session = undefined;
          },
          verify: output => {
            expect(warnings).toEqual([]);
            const scene = output.compilation.result.scene;
            const primitives = leaves(scene.primitives);
            const paths = primitives.filter(p => p.type === 'path');
            const texts = primitives.flatMap(p => (p.type === 'text' ? p.lines.map(line => line.text) : []));

            if (family === 'circle') expect(paths.map(p => p.id)).toEqual(values);
            else if (family === 'surface') {
              expect(paths.length).toBeGreaterThanOrEqual(2 * count);
              expect(scene.resources.clips.length).toBeGreaterThanOrEqual(1);
              expect(clippedGroupCount(scene.primitives)).toBe(count);
              expect(texts).toEqual(values);
            } else if (family === 'grid') {
              expect(paths).toHaveLength(2 * (count + 1));
            } else if (family === 'axes') {
              expect(paths.length).toBeGreaterThanOrEqual(4 * count);
              expect(texts).toContain('0');
              expect(texts).toContain('x');
              expect(texts).toContain('y');
              expect(texts.filter(text => text === values[0])).toHaveLength(2);
            } else if (family === 'array-data') {
              for (const value of values) expect(texts).toContain(JSON.stringify(value));
            } else if (family === 'matrix') {
              expect(paths.length).toBeGreaterThanOrEqual(2 * count);
              for (const value of values) expect(texts).toContain(value);
            } else if (family === 'chain') {
              // 每个单元 2 条路径 + 分叉/分支内/汇合共 count 条连线 = 3 * count
              expect(paths).toHaveLength(3 * count);
              expect(texts).toEqual(values);
            } else if (family === 'tree') {
              const edges = paths.filter(
                p => p.commands.length === 2 && p.commands[0].kind === 'move' && p.commands[1].kind === 'line',
              );
              expect(edges).toHaveLength(count - 1);
              expect(texts.toSorted()).toEqual(values.toSorted());
            } else if (family === 'block') {
              expect(paths.length).toBeGreaterThan(0);
              expect(texts).toContain('Card');
              for (const value of values) expect(texts).toContain(value);
            } else if (family === 'codeEntity') {
              expect(paths.length).toBeGreaterThan(0);
              expect(texts).toContain('Repository');
              for (const value of values) expect(texts).toContain(value);
            } else if (family === 'legend' || family === 'legend-wrap') {
              expect(paths.filter(p => p.id !== undefined).map(p => p.id)).toEqual(values);
              expect(texts).toEqual(values);
              if (family === 'legend-wrap') {
                // 圆形 sample 的局部中心相同，累加分组平移后应分布在多行。
                const rows = new Set<number>();
                const visit = (items: ReadonlyArray<ScenePrimitive>, y: number) => {
                  for (const item of items) {
                    if (item.type === 'group') {
                      const dy = (item.transforms ?? []).reduce(
                        (sum, t) => (t.kind === 'translate' ? sum + t.y : sum),
                        0,
                      );
                      visit(item.children, y + dy);
                    } else if (item.type === 'path' && item.id !== undefined) rows.add(Math.round(y));
                  }
                };
                visit(scene.primitives, 0);
                expect(rows.size).toBeGreaterThan(1);
              }
            } else if (family === 'legend-ramp') {
              expect(paths).toHaveLength(1);
              expect(texts).toEqual(values);
            } else {
              expect(texts).toEqual(values);
            }
          },
        };
      },
    );
  }
}
