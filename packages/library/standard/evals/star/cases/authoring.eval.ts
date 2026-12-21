import type { StarSchema } from '@retikz/standard/shape';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof StarSchema>> = [
  {
    id: 'star-fixed',
    task: '原点五角星，外半径20，内半径8。',
    expected: { namespace: 'standard', type: 'star', center: [0, 0], points: 5, outerRadius: 20, innerRadius: 8 },
    wrong: { innerRadius: 12 },
  },
  {
    id: 'star-ratio',
    task: '原点七角星，外半径16，内半径按四分之一比例给，旋转20度。',
    expected: {
      namespace: 'standard',
      type: 'star',
      center: [0, 0],
      points: 7,
      outerRadius: 16,
      innerRatio: 0.25,
      rotate: 20,
    },
    wrong: { innerRatio: 0.5 },
  },
];
