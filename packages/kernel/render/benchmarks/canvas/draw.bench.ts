import { drawScene } from '@retikz/render/canvas';
import { renderToCanvas } from '@retikz/render/canvas-dom';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { sceneCases } from '../../../_benchmarks/scenes';
import { sceneFitMatrix } from '../../src/_shared/canvas-viewport';
import { compileFrame, frameCounts } from '../_frames';
import { freshScene, makeCssVarScene, makeStaticAnimatedScene } from '../_static-workloads';

const CANVAS_WIDTH = 900;
const CANVAS_HEIGHT = 450;

const createSizedCanvas = () => {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  document.body.append(canvas);
  return canvas;
};

const hasPaintedPixels = (canvas: HTMLCanvasElement): boolean => {
  const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return true;
  }
  return false;
};

// 1. 静态 renderToCanvas 对齐 Kernel 共享整图配方（5 配方 × 4 档：100 / 1k / 10k / 100k）
for (const spec of sceneCases) {
  defineBenchmark(
    {
      sampleLimit: spec.sampleLimit,
      id: `static/canvas/draw/render-to-canvas/${spec.recipe}/${spec.count}`,
      dimensions: ['canvas', '静态', spec.label, 'renderToCanvas', spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      const canvas = createSizedCanvas();
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () => {
          renderToCanvas(canvas, scene);
          return canvas;
        },
        verify: output => {
          expect(output.width).toBe(CANVAS_WIDTH);
          expect(hasPaintedPixels(output)).toBe(true);
        },
        dispose: () => canvas.remove(),
      };
    },
    false,
    600_000,
  );
}

// 2. 裸 drawScene（剥离 getComputedStyle / clearRect / sceneFitMatrix 包装）对照
for (const spec of sceneCases.filter(item => item.recipe === 'flow' && item.count <= 1000)) {
  defineBenchmark(
    {
      id: `static/canvas/draw/draw-scene/${spec.recipe}/${spec.count}`,
      dimensions: ['canvas', '静态', '混合流程图', 'drawScene', spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      const canvas = createSizedCanvas();
      const ctx = canvas.getContext('2d')!;
      const fit = sceneFitMatrix(frame.compilation.result.scene.layout, CANVAS_WIDTH, CANVAS_HEIGHT, 1);
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
          ctx.setTransform(...fit);
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () => {
          drawScene(ctx, scene, { defaultFontFamily: 'sans-serif', currentColor: '#0f172a' });
          return canvas;
        },
        verify: output => expect(hasPaintedPixels(output)).toBe(true),
        dispose: () => canvas.remove(),
      };
    },
  );
}

// 3. 静态动画截帧（time: 100）与 CSS var(--...) 解析绘制专项
for (const count of [100, 1000] as const) {
  defineBenchmark(
    {
      id: `static/canvas/draw/snapshot/${count}`,
      dimensions: ['canvas', '静态', '动画截帧', 'renderToCanvas', `${count} 节点`],
    },
    () => {
      const base = makeStaticAnimatedScene(count);
      const canvas = createSizedCanvas();
      let scene = freshScene(base);
      return {
        beforeEach: () => {
          scene = freshScene(base);
        },
        run: () => {
          renderToCanvas(canvas, scene, { time: 100 });
          return canvas;
        },
        verify: output => expect(hasPaintedPixels(output)).toBe(true),
        dispose: () => canvas.remove(),
      };
    },
  );

  defineBenchmark(
    {
      id: `static/canvas/draw/css-var/${count}`,
      dimensions: ['canvas', '静态', 'CSS 变量', 'renderToCanvas', `${count} 节点`],
    },
    () => {
      const base = makeCssVarScene(count);
      const canvas = createSizedCanvas();
      const vars: Record<string, string> = { '--surface': '#cbd5e1', '--accent': '#2563eb' };
      const resolveCssVar = (name: string): string | undefined => vars[name];
      let scene = freshScene(base);
      return {
        beforeEach: () => {
          scene = freshScene(base);
        },
        run: () => {
          renderToCanvas(canvas, scene, { currentColor: '#0f172a', resolveCssVar });
          return canvas;
        },
        verify: output => expect(hasPaintedPixels(output)).toBe(true),
        dispose: () => canvas.remove(),
      };
    },
  );
}
