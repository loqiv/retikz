import type { BlockDescriptionSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockDescriptionSchema>> = [
  {
    id: 'blockDescription-hint',
    task: '卡片描述字符串 D，不加样式。',
    expected: { namespace: 'standard', type: 'blockDescription', text: 'D' },
    wrong: { text: 'T' },
    mustOmit: ['style'],
  },
  {
    id: 'blockDescription-style',
    task: '卡片描述字符串 x，字号10。',
    expected: { namespace: 'standard', type: 'blockDescription', text: 'x', style: { font: { size: 10 } } },
    wrong: { style: { font: { size: 12 } } },
  },
];
