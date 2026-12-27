import { buildSvgDocument, SvgOutputMode } from '@retikz/render/svg';
import type { SvgNode } from '@retikz/render/svg';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { sceneCases } from '../../../_benchmarks/scenes';
import { compileFrame, frameCounts } from '../_frames';
import { freshScene, makeStaticAnimatedScene, makeStaticOptimizeScene } from '../_static-workloads';

const countTags = (node: SvgNode, tag: string): number => {
  let total = node.tag === tag ? 1 : 0;
  for (const child of node.children ?? []) {
    if (typeof child !== 'string') total += countTags(child, tag);
  }
  return total;
};

// 1. 共享代表配方（Node / Path / 混合流程图 × 100 / 1k / 10k），剥离字符串序列化成本
const documentSpecs = sceneCases.filter(
  spec => (spec.recipe === 'node' || spec.recipe === 'path' || spec.recipe === 'flow') && spec.count <= 10_000,
);

for (const spec of documentSpecs) {
  defineBenchmark(
    {
      sampleLimit: spec.sampleLimit,
      id: `static/svg/document/hydratable/${spec.recipe}/${spec.count}`,
      dimensions: ['SVG 文档树（hydratable）', spec.label, spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () => buildSvgDocument(scene, { idPrefix: 'bench' }),
        verify: doc => {
          expect(doc.tag).toBe('svg');
          expect(doc.attrs.xmlns).toBeUndefined();
          if (spec.recipe === 'node') expect(countTags(doc, 'rect')).toBe(spec.nodes);
          else if (spec.recipe === 'path') expect(countTags(doc, 'path')).toBe(spec.paths);
          else expect(countTags(doc, 'linearGradient')).toBe(1);
        },
      };
    },
    false,
    600_000,
  );
}

// 2. 离线静态优化构建（不含序列化）
for (const count of [100, 1000]) {
  defineBenchmark(
    {
      id: `static/svg/document/static-optimize/${count}`,
      dimensions: ['SVG 文档树（static 优化）', '嵌套组+统一字体+重复曲线', `${count} 组`],
    },
    () => {
      const base = makeStaticOptimizeScene(count);
      let scene = freshScene(base);
      return {
        beforeEach: () => {
          scene = freshScene(base);
        },
        run: () => buildSvgDocument(scene, { idPrefix: 'opt', mode: SvgOutputMode.Static }),
        verify: doc => {
          expect(doc.tag).toBe('svg');
          expect(doc.attrs.xmlns).toBeUndefined();
          expect(doc.attrs['font-family']).toBe('Inter, sans-serif');
          expect(countTags(doc, 'use')).toBe(count);
        },
      };
    },
  );
}

// 3. 静态动画截帧（snapshotAt: 100，含镜头与多通道关键帧求值）
for (const count of [100, 1000]) {
  defineBenchmark(
    {
      id: `static/svg/document/snapshot/${count}`,
      dimensions: ['SVG 文档树（截帧）', '镜头+多通道动画截帧', `${count} 节点`],
    },
    () => {
      const base = makeStaticAnimatedScene(count);
      let scene = freshScene(base);
      return {
        beforeEach: () => {
          scene = freshScene(base);
        },
        run: () => buildSvgDocument(scene, { idPrefix: 'snap', snapshotAt: 100 }),
        verify: doc => {
          expect(doc.tag).toBe('svg');
          const camera = doc.children?.[0];
          expect(typeof camera !== 'string' && camera?.tag === 'g' && Boolean(camera.style?.transform)).toBe(true);
          expect(countTags(doc, 'rect') + countTags(doc, 'ellipse')).toBe(count);
        },
      };
    },
  );
}
