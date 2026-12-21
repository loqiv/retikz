import type { BlockTitleSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockTitleSchema>> = [
  {
    id: 'blockTitle-title',
    task: '卡片主标题字符串 T，标识 t。',
    expected: { namespace: 'standard', type: 'blockTitle', text: 'T', id: 't' },
    wrong: { text: 't' },
  },
  {
    id: 'blockTitle-style',
    task: '卡片主标题字符串 X，文字色 blue。',
    expected: { namespace: 'standard', type: 'blockTitle', text: 'X', style: { textColor: 'blue' } },
    wrong: { text: 'Y' },
  },
];
