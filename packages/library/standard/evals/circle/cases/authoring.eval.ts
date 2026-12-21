import type { CircleSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof CircleSchema>> = [
  {
    id: 'circle-radius',
    task: '原点半径 9 的整圆，标识 ring。',
    expected: { namespace: 'standard', type: 'circle', id: 'ring', center: [0, 0], radius: 9 },
    wrong: { radius: 18 },
    mustOmit: ['closed'],
  },
  {
    id: 'circle-diameter',
    task: '原点直径 18，起止角 20、90，显式开放。',
    expected: {
      namespace: 'standard',
      type: 'circle',
      center: [0, 0],
      diameter: 18,
      startAngle: 20,
      endAngle: 90,
      closed: 'open',
    },
    wrong: { diameter: 9 },
  },
  {
    id: 'circle-ends',
    task: '从 (1,2) 到 (9,8) 作直径，起点 30 度，扫角 -60 度，弦封口。',
    expected: {
      namespace: 'standard',
      type: 'circle',
      from: [1, 2],
      to: [9, 8],
      startAngle: 30,
      sweepAngle: -60,
      closed: 'chord',
    },
    wrong: { closed: 'sector' },
  },
  {
    id: 'circle-contain',
    task: '对角为原点和 (40,20)，内缩 2 后取内切圆，明确适配方式。',
    expected: { namespace: 'standard', type: 'circle', corner1: [0, 0], corner2: [40, 20], inset: 2, fit: 'contain' },
    wrong: { fit: 'cover' },
  },
  {
    id: 'circle-cover',
    task: '用起点为原点、宽40高20的盒，外扩1后取覆盖圆，终点为0度，扫角45度，闭合成扇形。',
    expected: {
      namespace: 'standard',
      type: 'circle',
      box: { x: 0, y: 0, width: 40, height: 20 },
      outset: 1,
      fit: 'cover',
      endAngle: 0,
      sweepAngle: 45,
      closed: 'sector',
    },
    wrong: { fit: 'contain' },
  },
];
