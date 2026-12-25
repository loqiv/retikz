import type { ArcSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof ArcSchema>> = [
  {
    id: 'arc-open',
    task: '以已有 hub 为中心，半径 8，从 30 度顺扫 90 度，显式不闭合。',
    expected: {
      namespace: 'standard',
      type: 'arc',
      center: { id: 'hub' },
      radius: 8,
      startAngle: 30,
      sweepAngle: 90,
      closed: 'open',
    },
    wrong: { sweepAngle: -90 },
    mustOmit: ['endAngle'],
  },
  {
    id: 'arc-chord',
    task: '原点椭圆弧，水平与垂直半轴分别 18 和 9，终点 60 度，扫角 -30 度，用弦闭合。',
    expected: {
      namespace: 'standard',
      type: 'arc',
      center: [0, 0],
      radius: { x: 18, y: 9 },
      endAngle: 60,
      sweepAngle: -30,
      closed: 'chord',
    },
    wrong: { closed: 'sector' },
  },
  {
    id: 'arc-sector',
    task: '原点半径 4，起止角 0 和 120，用两条半径闭合。',
    expected: {
      namespace: 'standard',
      type: 'arc',
      center: [0, 0],
      radius: 4,
      startAngle: 0,
      endAngle: 120,
      closed: 'sector',
    },
    wrong: { closed: 'open' },
  },
];
