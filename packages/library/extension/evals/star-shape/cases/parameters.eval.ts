import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'star-1',
    task: '七尖星，凹口离中心 4、尖端离中心 10，从朝上顺时针转 15°，倒角 1。',
    expected: {
      points: 7,
      innerRadius: 4,
      outerRadius: 10,
      rotate: 15,
      cornerRadius: 1,
    },
  },
  {
    id: 'star-2',
    task: '七尖星从朝上逆时针 15°，凹口半径 4、尖端半径 10，不指定倒角。',
    expected: {
      points: 7,
      innerRadius: 4,
      outerRadius: 10,
      rotate: -15,
    },
  },
];
