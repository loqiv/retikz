import type { BlockContentSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockContentSchema>> = [
  {
    id: 'blockContent-section',
    task: '主体间隔3，唯一子项为标题 S 的分区，内含仅值为 V 的字段。',
    expected: {
      namespace: 'standard',
      type: 'blockContent',
      gap: 3,
      children: [
        {
          namespace: 'standard',
          type: 'blockSection',
          title: 'S',
          children: [{ namespace: 'standard', type: 'blockField', value: 'V' }],
        },
      ],
    },
    wrong: { gap: 5 },
  },
  {
    id: 'blockContent-nodes',
    task: '主体直接依次放原点文字节点 B 和 A。',
    expected: {
      namespace: 'standard',
      type: 'blockContent',
      children: [
        { type: 'node', position: [0, 0], text: 'B' },
        { type: 'node', position: [0, 0], text: 'A' },
      ],
    },
    wrong: {
      children: [
        { type: 'node', position: [0, 0], text: 'A' },
        { type: 'node', position: [0, 0], text: 'B' },
      ],
    },
  },
];
