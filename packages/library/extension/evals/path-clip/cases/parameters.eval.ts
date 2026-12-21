import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'path-clip-1',
    task: '移动到原点，连线到 (3,2)，经单控制点 (4,8) 到 (6,2)，再经 (7,3)、(9,4) 两控制点到 (10,1)，闭合。整体用奇偶规则。',
    expected: {
      kind: 'path',
      params: {
        commands: [
          {
            kind: 'move',
            to: [0, 0],
          },
          {
            kind: 'line',
            to: [3, 2],
          },
          {
            kind: 'quad',
            control: [4, 8],
            to: [6, 2],
          },
          {
            kind: 'cubic',
            control1: [7, 3],
            control2: [9, 4],
            to: [10, 1],
          },
          {
            kind: 'close',
          },
        ],
        fillRule: 'evenodd',
      },
    },
  },
  {
    id: 'path-clip-2',
    task: '依次记录两段逆时针弧：圆心 (1,2)、半径 3、从 90° 到 0°；椭圆中心 (8,2)、横纵半轴 5 和 3、旋转 30°、从 60° 到 20°。不设填充规则。',
    expected: {
      kind: 'path',
      params: {
        commands: [
          {
            kind: 'arc',
            center: [1, 2],
            radius: 3,
            startAngle: 90,
            endAngle: 0,
            counterClockwise: true,
          },
          {
            kind: 'ellipseArc',
            center: [8, 2],
            radiusX: 5,
            radiusY: 3,
            rotation: 30,
            startAngle: 60,
            endAngle: 20,
            counterClockwise: true,
          },
        ],
      },
    },
  },
];
