import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-Cardinal-1', task: '四个主轴端口统一向外扩 4。', expected: { gap: 4 } },
  { id: 'boundary-Cardinal-2', task: '四向中点各向内缩 2。', expected: { gap: -2 } },
];
