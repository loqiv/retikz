import type { RectangleSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof RectangleSchema>> = [
  {
    id: 'rectangle-targets',
    task: '以已有 hub 和 (40,20) 为对角的矩形。',
    expected: { namespace: 'standard', type: 'rectangle', corner1: { id: 'hub' }, corner2: [40, 20] },
    wrong: { corner2: [20, 40] },
  },
  {
    id: 'rectangle-center',
    task: '中心在原点，宽30高10，圆角2。',
    expected: { namespace: 'standard', type: 'rectangle', center: [0, 0], width: 30, height: 10, cornerRadius: 2 },
    wrong: { width: 10, height: 30 },
  },
  {
    id: 'rectangle-square',
    task: '原点正方形，单边长字段写12。',
    expected: { namespace: 'standard', type: 'rectangle', center: [0, 0], side: 12 },
    wrong: { side: 6 },
  },
  {
    id: 'rectangle-corner',
    task: '首角原点，宽30高10。',
    expected: { namespace: 'standard', type: 'rectangle', corner1: [0, 0], width: 30, height: 10 },
    wrong: { height: 30 },
  },
];
