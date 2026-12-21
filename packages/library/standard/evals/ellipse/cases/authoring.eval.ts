import type { EllipseSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof EllipseSchema>> = [
  {
    id: 'ellipse-radii',
    task: '原点水平半轴18、竖直半轴9，旋转30度。',
    expected: { namespace: 'standard', type: 'ellipse', center: [0, 0], radius: { x: 18, y: 9 }, rotate: 30 },
    wrong: { radius: { x: 9, y: 18 } },
  },
  {
    id: 'ellipse-axes',
    task: '原点横径36、纵径18，从10度到90度开放。',
    expected: {
      namespace: 'standard',
      type: 'ellipse',
      center: [0, 0],
      diameterX: 36,
      diameterY: 18,
      startAngle: 10,
      endAngle: 90,
      closed: 'open',
    },
    wrong: { diameterY: 9 },
  },
  {
    id: 'ellipse-inset',
    task: '原点和(40,20)作对角，内缩3，起角0，扫角180，以弦闭合。',
    expected: {
      namespace: 'standard',
      type: 'ellipse',
      corner1: [0, 0],
      corner2: [40, 20],
      inset: 3,
      startAngle: 0,
      sweepAngle: 180,
      closed: 'chord',
    },
    wrong: { closed: 'open' },
  },
  {
    id: 'ellipse-outset',
    task: '原点宽40高20的盒外扩2，终角45，扫角-45，扇形闭合。',
    expected: {
      namespace: 'standard',
      type: 'ellipse',
      box: { x: 0, y: 0, width: 40, height: 20 },
      outset: 2,
      endAngle: 45,
      sweepAngle: -45,
      closed: 'sector',
    },
    wrong: { outset: 4 },
  },
];
