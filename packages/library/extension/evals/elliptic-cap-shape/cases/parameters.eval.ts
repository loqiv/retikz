import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'elliptic-cap-1',
    task: '端部沿水平方向排列，每端深入 5。',
    expected: {
      axis: 'horizontal',
      capDepth: 5,
    },
  },
  {
    id: 'elliptic-cap-2',
    task: '端部沿竖直方向排列，每端深入 3。',
    expected: {
      axis: 'vertical',
      capDepth: 3,
    },
  },
];
