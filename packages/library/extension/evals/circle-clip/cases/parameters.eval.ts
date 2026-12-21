import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'circle-clip-1',
    task: '圆心 (-3,4)，直径 10。',
    expected: {
      kind: 'circle',
      params: {
        cx: -3,
        cy: 4,
        r: 5,
      },
    },
  },
  {
    id: 'circle-clip-2',
    task: '圆心 (4,-3)，半径 10。',
    expected: {
      kind: 'circle',
      params: {
        cx: 4,
        cy: -3,
        r: 10,
      },
    },
  },
];
