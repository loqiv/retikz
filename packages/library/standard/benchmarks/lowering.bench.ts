import { naturalLayoutProposal } from '@retikz/core';
import { createAxes, createGrid, layoutSurfaceFrame, lowerAxes, lowerGrid } from '@retikz/standard/presentation';
import { createPolygon, createSector, lowerPolygon, lowerSector } from '@retikz/standard/shape';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

for (const count of [8, 64]) {
  defineBenchmark(
    {
      id: 'lowering/grid/n=' + count,
      dimensions: ['纯计算 lowering', 'lowerGrid', count + ' 格/轴'],
    },
    () => {
      const span = count * 10;
      const input = createGrid({
        bounds: { start: [0, 0], end: [span, span] },
        line: { spacing: 10, major: { every: 4, style: { strokeWidth: 2 } } },
        border: { padding: 4, style: { stroke: '#64748b' } },
      });
      return {
        run: () => lowerGrid(input),
        verify: result => {
          expect(result.children).toHaveLength(2 * (count + 1) + 1);
        },
      };
    },
  );

  defineBenchmark(
    {
      id: 'lowering/axes/n=' + count,
      dimensions: ['纯计算 lowering', 'lowerAxes', count + ' 格/轴'],
    },
    () => {
      const span = count * 10;
      const entries = Array.from({ length: count }, (_, i) => ({ value: (i + 1) * 10, text: 't' + i }));
      const input = createAxes({
        origin: { position: [0, 0], label: '0' },
        x: {
          extent: { negative: 0, positive: span },
          grid: { spacing: 10 },
          ticks: { source: { kind: 'spacing', spacing: 10, extent: 'positive' }, endpointGap: 0, labels: { entries } },
        },
        y: {
          extent: { negative: 0, positive: span },
          grid: { spacing: 10 },
          ticks: { source: { kind: 'spacing', spacing: 10, extent: 'positive' }, endpointGap: 0, labels: { entries } },
        },
      });
      return {
        run: () => lowerAxes(input),
        verify: result => {
          // 每轴网格 + 轴线 + 刻度 + 刻度标签 + 轴标签 + 原点标签
          expect(result.children.length).toBeGreaterThanOrEqual(6 * count + 3);
        },
      };
    },
  );
}

for (const sides of [16, 128]) {
  defineBenchmark(
    {
      id: 'lowering/polygon/n=' + sides,
      dimensions: ['纯计算 lowering', 'lowerPolygon', sides + ' 顶点'],
    },
    () => {
      const input = createPolygon({ center: [100, 100], radius: 60, sides });
      return {
        run: () => lowerPolygon(input),
        verify: result => {
          expect(result.children).toHaveLength(sides + 1);
        },
      };
    },
  );
}

defineBenchmark(
  {
    id: 'lowering/sector/ring',
    dimensions: ['纯计算 lowering', 'lowerSector', '环形单扇区'],
  },
  () => {
    const input = createSector({
      center: [50, 50],
      radius: { x: 40, y: 24 },
      innerRadius: { x: 20, y: 12 },
      startAngle: 15,
      endAngle: 145,
      label: { text: 'ring' },
    });
    return {
      run: () => lowerSector(input),
      verify: result => {
        expect(result.children).toHaveLength(5);
      },
    };
  },
);

defineBenchmark(
  {
    id: 'lowering/surface-frame/clipped',
    dimensions: ['纯计算 lowering', 'layoutSurfaceFrame', '圆角裁剪盒模型'],
  },
  () => {
    const frame = {
      padding: { top: 6, right: 8, bottom: 6, left: 8 },
      cornerRadius: 12,
      overflow: 'clip' as const,
      background: { fill: '#ffffff' as const },
      border: { stroke: '#0f172a' as const, strokeWidth: 1.5 },
    };
    const content = {
      allocationBounds: { x: -4, y: 2, width: 120, height: 48 },
      slotSize: { width: 120, height: 48 },
    };
    return {
      run: () => layoutSurfaceFrame(frame, naturalLayoutProposal, content),
      verify: result => {
        expect(result.allocationBounds).toEqual({ x: 0, y: 0, width: 136, height: 60 });
        expect(result.clip).toBeDefined();
        expect(result.background).toBeDefined();
        expect(result.border).toBeDefined();
      },
    };
  },
);
