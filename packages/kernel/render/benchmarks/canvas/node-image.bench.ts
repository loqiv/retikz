import { renderSceneToImage } from '@retikz/render/canvas-node';
import { expect } from 'vitest';

import { defineAsyncBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { sceneCases } from '../../../_benchmarks/scenes';
import { compileFrame, frameCounts } from '../_frames';
import { freshScene } from '../_static-workloads';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50] as const;

// 1. 共享混合图配方（sparse / flow × 100 / 1k / 10k，PNG DPR 1）
const imageSpecs = sceneCases.filter(
  spec => (spec.recipe === 'sparse' || spec.recipe === 'flow') && spec.count <= 10_000,
);

for (const spec of imageSpecs) {
  defineAsyncBenchmark(
    {
      sampleLimit: spec.sampleLimit,
      id: `static/canvas/node-image/png/${spec.recipe}/${spec.count}`,
      dimensions: ['Node 图片导出（PNG）', spec.recipe === 'flow' ? '混合流程图' : '稀疏连接图', spec.size],
    },
    () => {
      const frame = compileFrame(spec.create().ir);
      let scene = freshScene(frame.compilation.result.scene);
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = freshScene(frame.compilation.result.scene);
        },
        run: () =>
          renderSceneToImage(scene, {
            width: 900,
            height: 450,
            devicePixelRatio: 1,
            background: '#ffffff',
            format: 'png',
          }),
        verify: bytes => {
          expect(bytes).toBeInstanceOf(Uint8Array);
          expect(bytes.byteLength).toBeGreaterThan(1000);
          expect(Array.from(bytes.subarray(0, PNG_SIGNATURE.length))).toEqual(PNG_SIGNATURE);
        },
      };
    },
    false,
    600_000,
  );
}

// 2. 格式与高分屏编码对照（固定 100 节点混合流程图）
const flow100 = sceneCases.find(spec => spec.recipe === 'flow' && spec.count === 100)!;

defineAsyncBenchmark(
  {
    id: 'static/canvas/node-image/png-dpr2/flow/100',
    dimensions: ['Node 图片导出（格式/DPR）', 'PNG · DPR 2（1800×900）', flow100.size],
  },
  () => {
    const frame = compileFrame(flow100.create().ir);
    let scene = freshScene(frame.compilation.result.scene);
    return {
      observations: frameCounts(frame),
      beforeEach: () => {
        scene = freshScene(frame.compilation.result.scene);
      },
      run: () =>
        renderSceneToImage(scene, {
          width: 900,
          height: 450,
          devicePixelRatio: 2,
          background: '#ffffff',
          format: 'png',
        }),
      verify: bytes => {
        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes.byteLength).toBeGreaterThan(2000);
        expect(Array.from(bytes.subarray(0, PNG_SIGNATURE.length))).toEqual(PNG_SIGNATURE);
      },
    };
  },
);

defineAsyncBenchmark(
  {
    id: 'static/canvas/node-image/jpeg/flow/100',
    dimensions: ['Node 图片导出（格式/DPR）', 'JPEG · quality 85', flow100.size],
  },
  () => {
    const frame = compileFrame(flow100.create().ir);
    let scene = freshScene(frame.compilation.result.scene);
    return {
      observations: frameCounts(frame),
      beforeEach: () => {
        scene = freshScene(frame.compilation.result.scene);
      },
      run: () =>
        renderSceneToImage(scene, {
          width: 900,
          height: 450,
          devicePixelRatio: 1,
          background: '#ffffff',
          format: 'jpeg',
          quality: 85,
        }),
      verify: bytes => {
        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes.byteLength).toBeGreaterThan(1000);
        expect(Array.from(bytes.subarray(0, JPEG_SIGNATURE.length))).toEqual(JPEG_SIGNATURE);
      },
    };
  },
);

defineAsyncBenchmark(
  {
    id: 'static/canvas/node-image/webp/flow/100',
    dimensions: ['Node 图片导出（格式/DPR）', 'WebP · quality 85', flow100.size],
  },
  () => {
    const frame = compileFrame(flow100.create().ir);
    let scene = freshScene(frame.compilation.result.scene);
    return {
      observations: frameCounts(frame),
      beforeEach: () => {
        scene = freshScene(frame.compilation.result.scene);
      },
      run: () =>
        renderSceneToImage(scene, {
          width: 900,
          height: 450,
          devicePixelRatio: 1,
          background: '#ffffff',
          format: 'webp',
          quality: 85,
        }),
      verify: bytes => {
        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes.byteLength).toBeGreaterThan(500);
        expect(Array.from(bytes.subarray(0, 4))).toEqual(RIFF_SIGNATURE);
        expect(Array.from(bytes.subarray(8, 12))).toEqual(WEBP_SIGNATURE);
      },
    };
  },
);
