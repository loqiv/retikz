import type { PolygonSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof PolygonSchema>> = [
  {
    id: 'polygon-radius',
    task: '原点正六边形，外接半径10，旋转15度。',
    expected: { namespace: 'standard', type: 'polygon', center: [0, 0], sides: 6, radius: 10, rotate: 15 },
    wrong: { sides: 5 },
  },
  {
    id: 'polygon-edge',
    task: '原点正三角形，边长20。',
    expected: { namespace: 'standard', type: 'polygon', center: [0, 0], sides: 3, sideLength: 20 },
    wrong: { sideLength: 10 },
  },
];
