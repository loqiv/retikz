import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'mark-Ticks-1',
    task: '显式画一条刻线，相对法向倾斜负 60 度。',
    expected: { count: 1, angle: -60 },
    mustOmit: ['spacing'],
    counterexample: { expected: { count: 1, angle: 60 }, reason: '倾角正负颠倒' },
  },
  {
    id: 'mark-Ticks-2',
    task: '两条刻线，沿法向（显式零度），中心间隔 3。',
    expected: { count: 2, angle: 0, spacing: 3 },
  },
  {
    id: 'mark-Ticks-3',
    task: '三条刻线，相对法向倾斜正 60 度，中心间隔 1.5。',
    expected: { count: 3, angle: 60, spacing: 1.5 },
  },
];
