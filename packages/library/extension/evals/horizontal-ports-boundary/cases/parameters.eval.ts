import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-HorizontalPorts-1', task: '左右端口移到最上边并外扩 2。', expected: { gap: 2, bias: -1 } },
  { id: 'boundary-HorizontalPorts-2', task: '左右端口移到最下边并外扩 2。', expected: { gap: 2, bias: 1 } },
];
