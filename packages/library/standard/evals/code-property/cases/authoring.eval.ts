import type { CodePropertySchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof CodePropertySchema>> = [
  {
    id: 'codeProperty-flags',
    task: '属性名 p，标识 key，类型文本 T，说明 D，可选且只读。',
    expected: { name: 'p', id: 'key', typeText: 'T', description: 'D', optional: true, readonly: true },
    wrong: { optional: false },
  },
  {
    id: 'codeProperty-bare',
    task: '仅声明属性名 id，不显式指定可选或只读。',
    expected: { name: 'id' },
    wrong: { name: 'key' },
    mustOmit: ['optional', 'readonly'],
  },
];
