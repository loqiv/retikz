import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'parallelogram-1',
    task: '上边向左偏，斜边与水平夹角 60°，倒角 2。',
    expected: {
      slantDirection: 'left',
      slantAngle: 60,
      cornerRadius: 2,
    },
  },
  {
    id: 'parallelogram-2',
    task: '上边向右偏，斜边与水平夹角 30°。',
    expected: {
      slantDirection: 'right',
      slantAngle: 30,
    },
  },
];
