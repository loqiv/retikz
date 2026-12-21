import type { BlockFooterSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockFooterSchema>> = [
  {
    id: 'blockFooter-actions',
    task: '尾部主轴靠后，依次放原点文字节点 A、B。',
    expected: {
      namespace: 'standard',
      type: 'blockFooter',
      justifyContent: 'end',
      children: [
        { type: 'node', position: [0, 0], text: 'A' },
        { type: 'node', position: [0, 0], text: 'B' },
      ],
    },
    wrong: { justifyContent: 'start' },
  },
  {
    id: 'blockFooter-sparse',
    task: '空尾部内距3，省略子项。',
    expected: { namespace: 'standard', type: 'blockFooter', padding: 3 },
    wrong: { padding: 0 },
  },
];
