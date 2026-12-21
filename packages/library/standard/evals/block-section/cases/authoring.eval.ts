import type { BlockSectionSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockSectionSchema>> = [
  {
    id: 'blockSection-hidden',
    task: '分区标识 p，保留标题 T 但隐藏标题文字，摘要字符串 S，脚注 F，字段横排，列权重2比3。唯一字段仅字符串值 V。',
    expected: {
      namespace: 'standard',
      type: 'blockSection',
      id: 'p',
      title: 'T',
      hideTitle: true,
      summary: 'S',
      footnote: 'F',
      fieldDirection: 'row',
      columnRatio: [2, 3],
      children: [{ namespace: 'standard', type: 'blockField', value: 'V' }],
    },
    wrong: { hideTitle: false },
  },
  {
    id: 'blockSection-drawing',
    task: '分区摘要用原点文字节点 B，字段上下排，无标题。',
    expected: {
      namespace: 'standard',
      type: 'blockSection',
      summary: { type: 'node', position: [0, 0], text: 'B' },
      fieldDirection: 'column',
    },
    wrong: { fieldDirection: 'row' },
    mustOmit: ['title'],
  },
];
