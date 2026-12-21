import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'mark-Break-1', task: '断口用成对的波浪线，显式给出样式。', expected: { style: 'wave' } },
  { id: 'mark-Break-2', task: '用锯齿状折线表示断口。', expected: { style: 'zigzag' } },
];
