import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { sceneCases } from '../../../_benchmarks/scenes';
import { prepareSceneContent } from '../../src/_shared/scene';
import { resolveColor } from '../../src/canvas/emit/paint/draw';
import { compileFrame, frameCounts } from '../_frames';
import { freshScene, makeStaticAnimatedScene } from '../_static-workloads';

// 1. prepareSceneContent 冷建索引（每次 shallow-clone 绕开 WeakMap 缓存）
const prepareSpecs = sceneCases.filter(
  spec => (spec.recipe === 'node' || spec.recipe === 'flow') && spec.count <= 10_000,
);

for (const spec of prepareSpecs) {
  defineBenchmark(
    {
      sampleLimit: spec.sampleLimit,
      id: `static/shared/prepare-scene/${spec.recipe}/${spec.count}`,
      dimensions: ['场景内容预索引', spec.recipe === 'flow' ? '混合流程图（含资源）' : '纯矩形节点', spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () => prepareSceneContent(scene),
        verify: content => {
          expect(content.resourceMap.size).toBe(spec.recipe === 'flow' ? 1 : 0);
          expect(content.animationOccurrences).toHaveLength(0);
        },
      };
    },
  );
}

for (const count of [100, 1000] as const) {
  defineBenchmark(
    {
      id: `static/shared/prepare-scene/animated/${count}`,
      dimensions: ['场景内容预索引', '含镜头与多通道动画', `${count} 节点`],
    },
    () => {
      const base = makeStaticAnimatedScene(count);
      let scene = freshScene(base);
      return {
        beforeEach: () => {
          scene = freshScene(base);
        },
        run: () => prepareSceneContent(scene),
        verify: content => {
          expect(content.animationOccurrences.length).toBeGreaterThanOrEqual(count);
          expect(content.primitiveTracksMap.size).toBe(count);
        },
      };
    },
  );
}

// 2. Canvas 静态色彩与 CSS var(--...) 表达式解析
const varTable: Record<string, string> = {
  '--a': 'var(--b, #999999)',
  '--b': 'var(--c, #666666)',
  '--c': '#2563eb',
  '--accent': '#0f766e',
};
const resolveCssVar = (name: string): string | undefined => varTable[name];

defineBenchmark(
  {
    id: 'static/shared/resolve-color/hex',
    dimensions: ['静态色彩解析', '直通字面量（#hex）', '单次'],
  },
  () => ({
    run: () => resolveColor('#336699', { currentColor: '#111111', resolveCssVar }),
    verify: color => expect(color).toBe('#336699'),
  }),
);

defineBenchmark(
  {
    id: 'static/shared/resolve-color/current-color',
    dimensions: ['静态色彩解析', 'currentColor 继承', '单次'],
  },
  () => ({
    run: () => resolveColor('currentColor', { currentColor: '#111111', resolveCssVar }),
    verify: color => expect(color).toBe('#111111'),
  }),
);

defineBenchmark(
  {
    id: 'static/shared/resolve-color/var-1',
    dimensions: ['静态色彩解析', '单层 var(--accent)', '单次'],
  },
  () => ({
    run: () => resolveColor('var(--accent, #000000)', { currentColor: '#111111', resolveCssVar }),
    verify: color => expect(color).toBe('#0f766e'),
  }),
);

defineBenchmark(
  {
    id: 'static/shared/resolve-color/var-3-nested',
    dimensions: ['静态色彩解析', '3 层嵌套 var() 展开', '单次'],
  },
  () => ({
    run: () => resolveColor('var(--a, #000000)', { currentColor: '#111111', resolveCssVar }),
    verify: color => expect(color).toBe('#2563eb'),
  }),
);
