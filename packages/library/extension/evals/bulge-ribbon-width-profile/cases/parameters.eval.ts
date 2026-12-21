import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'bulge-1',
    task: '带子两端宽 2，中点鼓到 9。',
    expected: {
      base: 2,
      peak: 9,
    },
  },
  {
    id: 'bulge-2',
    task: '带子两端宽 9，中点收窄到 2。',
    expected: {
      base: 9,
      peak: 2,
    },
  },
];
