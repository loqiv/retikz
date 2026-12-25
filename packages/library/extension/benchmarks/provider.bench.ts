import { sidePortsBoundaryDefinition, ticksMarkDefinition, staggeredDotsPatternDefinition } from '@retikz/extension';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

const round = (n: number) => n;
for (const count of [3, 15]) {
  defineBenchmark({ id: 'boundary/ports/' + count, dimensions: ['连接面', '方向吸附', count * 4 + ' 个端口'] }, () => {
    const params = sidePortsBoundaryDefinition.paramsSchema.parse({ count });
    const box = { x: 0, y: 0, width: 100, height: 60, rotate: 0 };
    const target: [number, number] = [200, 0];
    return {
      run: () => sidePortsBoundaryDefinition.computeBoundaryPoint(box, target, params),
      verify: point => expect(point).toEqual([50, 0]),
    };
  });
}
defineBenchmark({ id: 'mark/ticks', dimensions: ['标记', '斜刻线', '3 条'] }, () => {
  const context = { params: { count: 3, angle: 30, spacing: 2 }, stroke: 'black', fill: 'none', strokeWidth: 1, round };
  return {
    run: () => [...ticksMarkDefinition.emit(context)],
    verify: result => {
      expect(result).toHaveLength(1);
      const [path] = result;
      if (path.type !== 'path') throw Error('刻线应生成路径');
      expect(path.commands.map(c => c.kind)).toEqual(['move', 'line', 'move', 'line', 'move', 'line']);
    },
  };
});
defineBenchmark({ id: 'pattern/staggered-dots', dimensions: ['图案', '交错圆点', '双圆单元'] }, () => {
  const context = {
    size: 12,
    color: '#123456',
    params: { radius: 2.5 },
    resolveLineStyle: (override: { color?: string }) => ({ color: override.color ?? '#123456' }),
    round,
  };
  return {
    run: () => {
      const output = staggeredDotsPatternDefinition.emit(context);
      return [...('motif' in output ? output.motif : output)];
    },
    verify: motif =>
      expect(motif).toMatchObject([
        { type: 'ellipse', cx: 3, cy: 3, rx: 2.5 },
        { type: 'ellipse', cx: 9, cy: 9, rx: 2.5 },
      ]),
  };
});
