import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-Compass-1', task: '八向端口的留白明确设为零。', expected: { gap: 0 } },
  { id: 'boundary-Compass-2', task: '八向端口外扩 3。', expected: { gap: 3 } },
];
