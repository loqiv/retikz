import type { BlockHeaderSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockHeaderSchema>> = [
  {
    id: 'blockHeader-sides',
    task: '头部前后缀分别为原点文字节点 A、B，内容间隔2，外层间隔6，内容依次为主标题 T 和描述 D。',
    expected: {
      namespace: 'standard',
      type: 'blockHeader',
      prefix: { type: 'node', position: [0, 0], text: 'A' },
      suffix: { type: 'node', position: [0, 0], text: 'B' },
      contentGap: 2,
      gap: 6,
      children: [
        { namespace: 'standard', type: 'blockTitle', text: 'T' },
        { namespace: 'standard', type: 'blockDescription', text: 'D' },
      ],
    },
    wrong: {
      prefix: { type: 'node', position: [0, 0], text: 'B' },
      suffix: { type: 'node', position: [0, 0], text: 'A' },
    },
  },
  {
    id: 'blockHeader-sparse',
    task: '仅设前缀为原点文字节点 B，不提供子项。',
    expected: { namespace: 'standard', type: 'blockHeader', prefix: { type: 'node', position: [0, 0], text: 'B' } },
    wrong: { prefix: { type: 'node', position: [0, 0], text: 'A' } },
    mustOmit: ['children'],
  },
];
