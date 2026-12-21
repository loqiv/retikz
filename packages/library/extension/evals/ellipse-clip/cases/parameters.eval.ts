import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'ellipse-clip-1',
    task: '以 (2,3) 为中心，全宽 20、全高 6。',
    expected: {
      kind: 'ellipse',
      params: {
        cx: 2,
        cy: 3,
        rx: 10,
        ry: 3,
      },
    },
  },
  {
    id: 'ellipse-clip-2',
    task: '以 (2,3) 为中心，全宽 6、全高 20。',
    expected: {
      kind: 'ellipse',
      params: {
        cx: 2,
        cy: 3,
        rx: 3,
        ry: 10,
      },
    },
  },
];
