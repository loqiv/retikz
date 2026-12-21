import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'boundary-SidePorts-1',
    task: '按上、右顺序开放，每边一个端口，内缩 2。',
    expected: { sides: ['top', 'right'], count: 1, gap: -2 },
    counterexample: { expected: { sides: ['right', 'top'], count: 1, gap: -2 }, reason: '端口边顺序颠倒' },
  },
  {
    id: 'boundary-SidePorts-2',
    task: '按下、左顺序开放，每边十六个端口，外扩 2。',
    expected: { sides: ['bottom', 'left'], count: 16, gap: 2 },
  },
];
