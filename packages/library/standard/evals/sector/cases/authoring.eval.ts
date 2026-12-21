import type { SectorSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof SectorSchema>> = [
  {
    id: 'sector-reference',
    task: '用已存在的 hub 为圆心，外半径10，显式内半径0，从20度扫过-90度。',
    expected: {
      namespace: 'standard',
      type: 'sector',
      center: { id: 'hub' },
      radius: 10,
      innerRadius: 0,
      startAngle: 20,
      sweepAngle: -90,
    },
    wrong: { sweepAngle: 90 },
  },
  {
    id: 'sector-solid',
    task: '已有 hub 为中心，外半轴18和9，内半轴均显式为0，起终角10和70。',
    expected: {
      namespace: 'standard',
      type: 'sector',
      center: { id: 'hub' },
      radius: { x: 18, y: 9 },
      innerRadius: { x: 0, y: 0 },
      startAngle: 10,
      endAngle: 70,
    },
    wrong: { endAngle: 60 },
  },
  {
    id: 'sector-ring',
    task: '原点圆环扇区，外半径15内半径5，终角120，扫角90。',
    expected: {
      namespace: 'standard',
      type: 'sector',
      center: [0, 0],
      radius: 15,
      innerRadius: 5,
      endAngle: 120,
      sweepAngle: 90,
    },
    wrong: { innerRadius: 10 },
  },
  {
    id: 'sector-elliptic',
    task: '原点椭圆环扇区，外半轴18和9，内半轴8和4，起止角分别0和60，标签文本为 P。',
    expected: {
      namespace: 'standard',
      type: 'sector',
      center: [0, 0],
      radius: { x: 18, y: 9 },
      innerRadius: { x: 8, y: 4 },
      startAngle: 0,
      endAngle: 60,
      label: { text: 'P' },
    },
    wrong: { innerRadius: { x: 4, y: 8 } },
  },
];
