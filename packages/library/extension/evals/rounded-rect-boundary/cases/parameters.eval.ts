import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-RoundedRect-1', task: '取消圆角（显式写零），外扩 6。', expected: { radius: 0, gap: 6 } },
  { id: 'boundary-RoundedRect-2', task: '圆角半径 6，外扩量明确为零。', expected: { radius: 6, gap: 0 } },
];
