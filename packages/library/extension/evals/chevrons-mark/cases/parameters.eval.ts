import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'mark-Chevrons-1', task: '只画一个折角。', expected: { count: 1 }, mustOmit: ['spacing'] },
  {
    id: 'mark-Chevrons-2',
    task: '显式指定双折角，中心距 4。',
    expected: { count: 2, spacing: 4 },
    counterexample: { expected: { count: 2, spacing: 2 }, reason: '误把总距减半' },
  },
  { id: 'mark-Chevrons-3', task: '三重折角，间隔 2。', expected: { count: 3, spacing: 2 } },
];
