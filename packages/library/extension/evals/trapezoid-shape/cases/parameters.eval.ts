import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'trapezoid-1',
    task: '下边缩到上边的一半，倒角 2。',
    expected: {
      shortSide: 'bottom',
      shortSideRatio: 0.5,
      cornerRadius: 2,
    },
  },
  {
    id: 'trapezoid-2',
    task: '上边缩到下边的四分之三。',
    expected: {
      shortSide: 'top',
      shortSideRatio: 0.75,
    },
  },
];
