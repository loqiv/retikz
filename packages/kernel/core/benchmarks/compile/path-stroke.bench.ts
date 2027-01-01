import { bindPathTargets, layoutPath } from '@retikz/core';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { emitPath } from '../../src/compile/path';
import { createPathBenchmarkFixture, verifyPathBenchmarkFixture, verifyPathBenchmarkResult } from '../_path-workloads';

for (const scale of [16, 1024] as const) {
  defineBenchmark(
    {
      id: `compile/path/bind-targets/${scale}`,
      dimensions: ['目标绑定', '真实引用 · 两端节点 · 平移坐标系', `${scale}目标`],
    },
    () => {
      const fixture = createPathBenchmarkFixture('reference-clip', scale);
      verifyPathBenchmarkFixture(fixture);
      return {
        run: () => bindPathTargets(fixture.resolution, fixture.freshContext()),
        verify: result => {
          expect(result.targetMap).toEqual(fixture.expected.targetMap);
          expect(result.targetMap.size).toBe(scale);
          expect([...result.targetMap.values()][0].point).toEqual([0, 0]);
          expect([...result.targetMap.values()].at(-1)?.point).toEqual([(scale - 1) * 10, 0]);
          expect(result.canonicalPath.children).toEqual(fixture.resolution.canonicalPath.children);
          verifyPathBenchmarkResult(fixture, fixture.expected);
        },
      };
    },
  );
}

defineBenchmark(
  {
    id: 'compile/path/stroke-layout/1024',
    dimensions: ['独立路径布局', '绑定已准备 · 16标签/16标记/双端箭头', '1024步骤'],
  },
  () => {
    const fixture = createPathBenchmarkFixture('combined', 1024);
    const { resolution, context, expected } = fixture;
    verifyPathBenchmarkFixture(fixture);
    const before = JSON.stringify({ canon: resolution.canonicalPath, targets: [...expected.targetMap] });
    return {
      run: () => layoutPath(resolution, context, { targetMap: expected.targetMap }),
      verify: result => {
        expect(result.targetMap).toBe(expected.targetMap);
        expect(result.layout).toEqual(expected.layout);
        expect(result.layout.body?.kind).toBe('interrupted');
        expect(result.layout.labels?.host).toHaveLength(16);
        expect(result.layout.marks).toHaveLength(16);
        expect(JSON.stringify({ canon: resolution.canonicalPath, targets: [...expected.targetMap] })).toBe(before);
        verifyPathBenchmarkResult(fixture, fixture.expected);
      },
    };
  },
);

defineBenchmark(
  {
    id: 'compile/path/stroke-emit/1024',
    dimensions: ['独立路径绘制', '布局与资源已准备 · 16标签/16标记/双端箭头', '1024步骤'],
  },
  () => {
    const fixture = createPathBenchmarkFixture('combined', 1024);
    const { resolution, context, expected } = fixture;
    verifyPathBenchmarkFixture(fixture);
    const { layout } = expected;
    const before = JSON.stringify(layout);
    return {
      run: () => emitPath(resolution, layout, context),
      verify: result => {
        expect(result.overall).toEqual(expected.emit.overall);
        expect(JSON.stringify(layout)).toBe(before);
        verifyPathBenchmarkResult(fixture, fixture.expected);
      },
    };
  },
);
