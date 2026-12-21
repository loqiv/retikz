import type { LogicBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof LogicBlockSchema>> = [
  {
    id: 'logicBlock-flow',
    task: '逻辑 S，分组正文只含一个节，标识 read，标题 Fetch，脚注 F，字段横排。只含标签 msg 值 ok 的字段。',
    expected: {
      namespace: 'standard',
      type: 'logicBlock',
      name: 'S',
      body: {
        sections: [
          {
            id: 'read',
            title: 'Fetch',
            footnote: 'F',
            fieldDirection: 'row',
            items: [{ label: 'msg', value: 'ok' }],
          },
        ],
      },
    },
    wrong: { body: 'ok' },
  },

  {
    id: 'logicBlock-group',
    task: '逻辑 L，有两节正文，第一节标题 A 但隐藏，内容字符串 a，第二节无标题，仅有字符串 b。',
    expected: {
      namespace: 'standard',
      type: 'logicBlock',
      name: 'L',
      body: { sections: [{ title: 'A', hideTitle: true, items: ['a'] }, { items: ['b'] }] },
    },
    wrong: { body: ['a', 'b'] },
  },
  {
    id: 'logicBlock-single',
    task: '逻辑 L，正文整段 ok，隐藏全部区标题。',
    expected: { namespace: 'standard', type: 'logicBlock', name: 'L', body: 'ok', hiddenSectionTitles: true },
    wrong: { hiddenSectionTitles: false },
  },
  {
    id: 'logicBlock-mixed',
    task: '逻辑 L，正文依次为原点文字节点 A 和标识 s 的纵排字段，标签 x 值 y。',
    expected: {
      namespace: 'standard',
      type: 'logicBlock',
      name: 'L',
      body: [
        { type: 'node', position: [0, 0], text: 'A' },
        { id: 's', direction: 'column', label: 'x', value: 'y' },
      ],
    },
    wrong: { body: ['A', { id: 's', direction: 'column', label: 'x', value: 'y' }] },
  },
];
