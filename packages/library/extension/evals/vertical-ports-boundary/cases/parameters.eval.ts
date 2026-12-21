import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-VerticalPorts-1', task: '上下端口偏至最左，边界内缩 1。', expected: { gap: -1, bias: -1 } },
  {
    id: 'boundary-VerticalPorts-2',
    task: '上下端口从中间向右移动半个半宽，边界内缩 1。',
    expected: { gap: -1, bias: 0.5 },
  },
];
