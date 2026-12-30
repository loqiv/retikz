import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { calculateGeometryAtPaths, calculateHydrationGeometry } from '../../src/_hydration/geometry';
import { makeHydrationGeometryWorkload } from '../_static-workloads';

for (const count of [100, 1000, 10_000] as const) {
  const sampleLimit = count === 10_000 ? 10 : undefined;

  // 1. 按 ID 全树扫描聚合（含嵌套变换组与三次曲线）
  defineBenchmark(
    {
      sampleLimit,
      id: `static/hydration/geometry-scan/single/${count}`,
      dimensions: ['静态几何聚合', '全树按 ID 扫描（1 图元）', `${count} 图元`],
    },
    () => {
      const workload = makeHydrationGeometryWorkload(count);
      const expected = calculateGeometryAtPaths(workload.scene, workload.singlePaths);
      expect(expected).toBeDefined();
      return {
        run: () => calculateHydrationGeometry(workload.scene, workload.singleId),
        verify: result => expect(result).toEqual(expected),
      };
    },
  );

  defineBenchmark(
    {
      sampleLimit,
      id: `static/hydration/geometry-scan/multi-8/${count}`,
      dimensions: ['静态几何聚合', '全树按 ID 扫描（8 图元聚合）', `${count} 图元`],
    },
    () => {
      const workload = makeHydrationGeometryWorkload(count);
      const expected = calculateGeometryAtPaths(workload.scene, workload.multiPaths);
      expect(expected).toBeDefined();
      return {
        run: () => calculateHydrationGeometry(workload.scene, workload.targetId),
        verify: result => expect(result).toEqual(expected),
      };
    },
  );

  // 2. 按预索引路径定向聚合（验证与背景规模无关的 O(k·d) 下界）
  defineBenchmark(
    {
      sampleLimit,
      id: `static/hydration/geometry-paths/single/${count}`,
      dimensions: ['静态几何聚合', '预索引路径聚合（1 图元）', `${count} 背景图元`],
    },
    () => {
      const workload = makeHydrationGeometryWorkload(count);
      const expected = calculateHydrationGeometry(workload.scene, workload.singleId);
      expect(expected).toBeDefined();
      return {
        run: () => calculateGeometryAtPaths(workload.scene, workload.singlePaths),
        verify: result => expect(result).toEqual(expected),
      };
    },
  );

  defineBenchmark(
    {
      sampleLimit,
      id: `static/hydration/geometry-paths/multi-8/${count}`,
      dimensions: ['静态几何聚合', '预索引路径聚合（8 图元聚合）', `${count} 背景图元`],
    },
    () => {
      const workload = makeHydrationGeometryWorkload(count);
      const expected = calculateHydrationGeometry(workload.scene, workload.targetId);
      expect(expected).toBeDefined();
      return {
        run: () => calculateGeometryAtPaths(workload.scene, workload.multiPaths),
        verify: result => expect(result).toEqual(expected),
      };
    },
  );
}
