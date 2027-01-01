import { resolveCoreProviderDependencies } from '@retikz/core';
import type { IRScene, ScenePrimitive } from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';
import { createRibbon, ribbonProvider } from '@retikz/standard/ribbon';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

const definitions = resolveCoreProviderDependencies({
  contributions: [{ roots: [ribbonProvider.key], providers: [ribbonProvider] }],
});

const leaves = (items: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  items.flatMap(p => (p.type === 'group' ? leaves(p.children) : [p]));

type RibbonScenario = 'ribbon-sankey' | 'ribbon-chord' | 'ribbon-general';

const scenarios: ReadonlyArray<{ id: RibbonScenario; label: string }> = [
  { id: 'ribbon-sankey', label: '桑基平行截面快路径' },
  { id: 'ribbon-chord', label: '共圆心解析和弦' },
  { id: 'ribbon-general', label: '多段变宽端帽与标签' },
];

function authorRibbons(scenario: RibbonScenario, count: number): IRScene['children'] {
  switch (scenario) {
    case 'ribbon-sankey':
      return Array.from({ length: count }, (_, i) => {
        const y0 = 20 + (i % 16) * 28;
        const y1 = 20 + ((i * 5 + 3) % 16) * 28;
        return createRibbon({
          id: 'sankey-' + i,
          start: [40, y0],
          end: [240, y1],
          width: 18,
          crossSection: 'section',
          style: { fill: '#3b82f6', opacity: { fill: 0.45 } },
        });
      });
    case 'ribbon-chord': {
      const cx = 200;
      const cy = 200;
      const r = 140;
      const rim = { kind: 'arc' as const, center: [cx, cy] as [number, number], side: 'inner' as const };
      return Array.from({ length: count }, (_, i) => {
        const a0 = (i / count) * Math.PI * 2;
        const a1 = a0 + Math.PI * 0.72;
        return createRibbon({
          id: 'chord-' + i,
          start: { position: [cx + r * Math.cos(a0), cy + r * Math.sin(a0)], width: 14, cap: rim },
          end: { position: [cx + r * Math.cos(a1), cy + r * Math.sin(a1)], width: 10, cap: rim },
          curve: 'chord',
          style: { fill: '#0ea5e9', opacity: { fill: 0.4 } },
        });
      });
    }
    case 'ribbon-general':
      return Array.from({ length: count }, (_, i) => {
        const row = i * 44;
        return createRibbon({
          id: 'flow-' + i,
          start: { position: [24, row + 18], width: 22, cap: 'round' },
          via: [{ position: [120, row + 18], curve: 'line' }],
          end: {
            position: [260, row + 36],
            width: 16,
            curve: 's-curve',
            cap: { kind: 'arrow', tip: 'align', length: 16, wing: 28 },
          },
          width: { value: 20, stops: [{ offset: 0.5, width: 10 }], interpolation: 'smooth' },
          strokeSides: 'edges',
          style: { fill: '#dbeafe', stroke: '#1d4ed8', strokeWidth: 1.5 },
          label: [
            { text: 'F' + i, position: { segment: 0, offset: 0.4 }, placement: 'inside', font: { size: 11 } },
            { text: 'T' + i, position: 'end', distance: 6, font: { size: 11 } },
          ],
        });
      });
  }
}

for (const count of [8, 64]) {
  for (const { id: scenario, label } of scenarios) {
    defineBenchmark(
      {
        id: 'mount/' + scenario + '/n=' + count,
        dimensions: ['首次 mount（多实体）', label, count + ' 实例'],
      },
      () => {
        const source: IRScene = {
          type: 'scene',
          version: 1,
          children: authorRibbons(scenario, count),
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
            const primitives = leaves(output.compilation.result.scene.primitives);
            const paths = primitives.filter(p => p.type === 'path');
            const texts = primitives.filter(p => p.type === 'text');
            if (scenario === 'ribbon-general') {
              // 每条带：1 填充轮廓 + 2 开放侧边描边，2 个标签
              expect(paths).toHaveLength(3 * count);
              expect(texts).toHaveLength(2 * count);
            } else {
              expect(paths).toHaveLength(count);
              expect(texts).toHaveLength(0);
            }
          },
        };
      },
    );
  }
}
