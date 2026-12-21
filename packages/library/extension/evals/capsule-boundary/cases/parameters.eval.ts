import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-Capsule-1', task: '胶囊紧贴实际形状，再向外留 2。', expected: { fit: 'tight', gap: 2 } },
  { id: 'boundary-Capsule-2', task: '胶囊按轴对齐外包框拟合，再向外留 2。', expected: { fit: 'bounds', gap: 2 } },
];
