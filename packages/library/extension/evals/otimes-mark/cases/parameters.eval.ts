import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'mark-Otimes-1', task: '在交叉线下绘制实心圆底。', expected: { filled: true } },
  { id: 'mark-Otimes-2', task: '显式关闭圆底填充。', expected: { filled: false } },
];
