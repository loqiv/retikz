import { hitTest as hitTestWithContext } from '@retikz/render/canvas';
import { hitTest } from '@retikz/render/canvas-dom';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { sceneCases } from '../../../_benchmarks/scenes';
import { compileFrame } from '../_frames';
import { makeSceneInput } from '../_workloads';

// 1. 平铺矩形命中（100 / 1,000 常规 + 10,000 限次参考）
for (const count of [100, 1000, 10_000] as const) {
  const sampleLimit = count === 10_000 ? 10 : undefined;
  for (const [label, index] of [
    ['顶层', count - 1],
    ['底层', 0],
    ['未命中', -1],
  ] as const) {
    defineBenchmark(
      {
        sampleLimit,
        id: `canvas/hit/rect/${label}/${count}`,
        dimensions: ['canvas', '专项', `矩形·${label}`, '命中', String(count)],
      },
      () => {
        const { scene } = compileFrame(makeSceneInput('矩形', count)).compilation.result;
        const point =
          index < 0 ? { x: -100, y: -100 } : { x: 12 + (index % 50) * 18, y: 12 + Math.floor(index / 50) * 18 };
        return { run: () => hitTest(scene, point), verify: id => expect(id).toBe(index < 0 ? null : 'n' + index) };
      },
    );
  }
}

// 2. 混合流程图命中（含嵌套变换组、椭圆、菱形与带箭头曲线路径，100 / 1,000）
for (const spec of sceneCases.filter(item => item.recipe === 'flow' && item.count <= 1000)) {
  const lastGroup = spec.count / 10 - 1;
  const topPoint = { x: (lastGroup % 10) * 1000 + 720, y: Math.floor(lastGroup / 10) * 400 + 160 };
  const bottomPoint = { x: 0, y: 0 };
  const missPoint = { x: -500, y: -500 };

  for (const [label, point, expectedId] of [
    ['顶层', topPoint, `node-${lastGroup}-9`],
    ['底层', bottomPoint, 'node-0-0'],
    ['未命中', missPoint, null],
  ] as const) {
    defineBenchmark(
      {
        id: `canvas/hit/flow/${label}/${spec.count}`,
        dimensions: ['canvas', '专项', `混合流程图·${label}`, '命中', String(spec.count)],
      },
      () => {
        const { scene } = compileFrame(spec.create().ir).compilation.result;
        return { run: () => hitTest(scene, point), verify: id => expect(id).toBe(expectedId) };
      },
    );
  }
}

// 3. 显式复用 2D context 的底层 @retikz/render/canvas hitTest 对照（1,000 混合流程图）
const flow1000 = sceneCases.find(item => item.recipe === 'flow' && item.count === 1000)!;
const lastGroup1000 = flow1000.count / 10 - 1;

for (const [label, point, expectedId] of [
  [
    '顶层',
    { x: (lastGroup1000 % 10) * 1000 + 720, y: Math.floor(lastGroup1000 / 10) * 400 + 160 },
    `node-${lastGroup1000}-9`,
  ],
  ['未命中', { x: -500, y: -500 }, null],
] as const) {
  defineBenchmark(
    {
      id: `canvas/hit/flow-ctx/${label}/${flow1000.count}`,
      dimensions: ['canvas', '专项', `混合流程图·${label}`, '显式 context 命中', String(flow1000.count)],
    },
    () => {
      const { scene } = compileFrame(flow1000.create().ir).compilation.result;
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context2d = canvas.getContext('2d')!;
      return {
        run: () => hitTestWithContext(scene, point, { context2d }),
        verify: id => expect(id).toBe(expectedId),
      };
    },
  );
}
