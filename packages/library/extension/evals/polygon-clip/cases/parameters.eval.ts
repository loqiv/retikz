import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'polygon-clip-1',
    task: '依次连接 (0,0)、(8,0)、(1,6)，不重复首点。',
    expected: {
      kind: 'polygon',
      params: {
        points: [
          [0, 0],
          [8, 0],
          [1, 6],
        ],
      },
    },
  },
  {
    id: 'polygon-clip-2',
    task: '依次连接 (0,0)、(1,6)、(8,0)，不重复首点。',
    expected: {
      kind: 'polygon',
      params: {
        points: [
          [0, 0],
          [1, 6],
          [8, 0],
        ],
      },
    },
  },
];
