import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'arc-cap-1',
    task: '端帽局部圆心沿外向偏 3、截面轴不偏，半径 5，取长弧。',
    expected: {
      center: [3, 0],
      radius: 5,
      sweep: 'long',
    },
  },
  {
    id: 'arc-cap-2',
    task: '局部圆心沿外向偏 3、截面轴不偏，半径 5，明确选择短弧。',
    expected: {
      center: [3, 0],
      radius: 5,
      sweep: 'short',
    },
  },
];
