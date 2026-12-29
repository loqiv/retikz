import { renderToSvgString, SvgOutputMode } from '@retikz/render/svg';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { sceneCases } from '../../../_benchmarks/scenes';
import { compileFrame, frameCounts } from '../_frames';
import { freshScene, makeStaticOptimizeScene } from '../_static-workloads';

// 1. 对齐 Kernel 共享整图配方（5 配方 × 4 档：100 / 1k / 10k / 100k）
for (const spec of sceneCases) {
  defineBenchmark(
    {
      sampleLimit: spec.sampleLimit,
      id: `static/svg/string/hydratable/${spec.recipe}/${spec.count}`,
      dimensions: ['SVG 字符串（hydratable）', spec.label, spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () => renderToSvgString(scene, { idPrefix: 'bench' }),
        verify: svg => {
          expect(svg).toContain('<svg');
          if (spec.recipe === 'flow') {
            expect(svg).toContain('<linearGradient');
            expect(svg).toContain('0.0');
            expect(svg).toContain('node-' + (spec.count / 10 - 1) + '-9');
          } else {
            expect(svg.match(/<rect\b/g) ?? []).toHaveLength(spec.nodes);
            expect(svg.match(/<path\b/g) ?? []).toHaveLength(spec.paths);
          }
        },
      };
    },
    false,
    600_000,
  );
}

// 2. 离线静态模式（SvgOutputMode.Static）：混合流程图对照（100 / 1k / 10k）
for (const spec of sceneCases.filter(item => item.recipe === 'flow' && item.count <= 10_000)) {
  defineBenchmark(
    {
      sampleLimit: spec.sampleLimit,
      id: `static/svg/string/static-flow/${spec.count}`,
      dimensions: ['SVG 字符串（static）', '混合流程图', spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () => renderToSvgString(scene, { idPrefix: 'bench', mode: SvgOutputMode.Static }),
        verify: svg => {
          expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
          expect(svg).not.toContain('data-retikz-id=');
          expect(svg).toContain('<linearGradient');
          expect(svg).toContain('0.0');
        },
      };
    },
    false,
    600_000,
  );
}

// 3. 离线静态优化专项（空组拍平 + 连续变换合并 + 主字体提升 + <defs>/<use> 路径复用）
for (const count of [100, 1000]) {
  defineBenchmark(
    {
      id: `static/svg/string/static-optimize/${count}`,
      dimensions: ['SVG 字符串（static 优化）', '嵌套组+统一字体+重复曲线', `${count} 组`],
    },
    () => {
      const base = makeStaticOptimizeScene(count);
      let scene = freshScene(base);
      return {
        beforeEach: () => {
          scene = freshScene(base);
        },
        run: () => renderToSvgString(scene, { idPrefix: 'opt', mode: SvgOutputMode.Static }),
        verify: svg => {
          expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
          expect(svg).toContain('font-family="Inter, sans-serif"');
          expect(svg).toContain('<defs><path id="retikz-path-opt-0"');
          expect(svg.match(/<use\b/g) ?? []).toHaveLength(count);
        },
      };
    },
  );
}
