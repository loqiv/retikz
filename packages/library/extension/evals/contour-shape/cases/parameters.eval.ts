import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'contour-1',
    task: '依次取 (0,0)、(8,0)、(2,5)，倒圆 1。',
    expected: {
      points: [
        [0, 0],
        [8, 0],
        [2, 5],
      ],
      cornerRadius: 1,
    },
  },
  {
    id: 'contour-2',
    task: '反向绕行，依次取 (0,0)、(2,5)、(8,0)，不指定倒角。',
    expected: {
      points: [
        [0, 0],
        [2, 5],
        [8, 0],
      ],
    },
  },
];
