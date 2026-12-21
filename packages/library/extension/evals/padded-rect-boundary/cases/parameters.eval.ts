import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'boundary-PaddedRect-1',
    task: '上外扩 2，右内缩 1，下外扩 5，左边显式留零。',
    expected: { top: 2, right: -1, bottom: 5, left: 0 },
  },
  {
    id: 'boundary-PaddedRect-2',
    task: '只在右边外扩 5、下边内缩 1。',
    expected: { right: 5, bottom: -1 },
    mustOmit: ['top', 'left'],
    counterexample: { expected: { right: 5, bottom: 1 }, reason: '底边内缩误写成外扩' },
  },
];
