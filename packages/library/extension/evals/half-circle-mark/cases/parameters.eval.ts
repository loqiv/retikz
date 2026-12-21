import type { Task } from '../../subject';

export const cases: Array<Task> = [
  { id: 'mark-HalfCircle-1', task: '填充上半圆。', expected: { side: 'top' } },
  { id: 'mark-HalfCircle-2', task: '填充下半圆。', expected: { side: 'bottom' } },
  { id: 'mark-HalfCircle-3', task: '填充左半圆。', expected: { side: 'left' } },
  { id: 'mark-HalfCircle-4', task: '填充右半圆。', expected: { side: 'right' } },
];
