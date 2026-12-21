import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'hexagon-1',
    task: '两端肩部的水平深度为 6，顶点倒圆 2。',
    expected: {
      shoulderDepth: 6,
      cornerRadius: 2,
    },
  },
  {
    id: 'hexagon-2',
    task: '两端肩部深度改为 2，倒圆 1。',
    expected: {
      shoulderDepth: 2,
      cornerRadius: 1,
    },
  },
];
