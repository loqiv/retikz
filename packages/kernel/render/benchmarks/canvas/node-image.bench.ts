import { renderSceneToImage } from '@retikz/render/canvas-node';
import { expect } from 'vitest';

import { defineAsyncBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { compileFrame, frameCounts } from '../_frames';
import { makeSceneInput } from '../_workloads';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

for (const count of [100, 1000]) {
  defineAsyncBenchmark(
    {
      id: 'canvas/node-image/mixed/' + count,
      dimensions: ['canvas-node', '专项', '混合流程图', 'PNG 编码', String(count)],
    },
    () => {
      const frame = compileFrame(makeSceneInput('混合流程图', count));
      let scene = frame.compilation.result.scene;
      return {
        observations: frameCounts(frame),
        beforeEach: () => {
          scene = { ...scene };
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
  );
}
