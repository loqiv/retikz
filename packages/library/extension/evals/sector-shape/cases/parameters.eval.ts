import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'sector-1',
    task: '从向右到向下画实心四分之一圆，半径 10。',
    expected: {
      innerRadius: 0,
      outerRadius: 10,
      startAngle: 0,
      endAngle: 90,
    },
  },
  {
    id: 'sector-2',
    task: '从向右到向下只画半径 10 的开放圆弧。',
    expected: {
      innerRadius: 10,
      outerRadius: 10,
      startAngle: 0,
      endAngle: 90,
    },
  },
  {
    id: 'sector-3',
    task: '四分之一圆环，起角 0°、终角 90°，内外半径分别 6、10，倒角 1。',
    expected: {
      innerRadius: 6,
      outerRadius: 10,
      startAngle: 0,
      endAngle: 90,
      cornerRadius: 1,
    },
  },
];
