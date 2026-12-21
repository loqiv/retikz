import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'boundary-Center-1', task: '中心横向偏移 +3、纵向偏移 -2。', expected: { offsetX: 3, offsetY: -2 } },
  { id: 'boundary-Center-2', task: '中心横向偏移 -2、纵向偏移 +3。', expected: { offsetX: -2, offsetY: 3 } },
];
