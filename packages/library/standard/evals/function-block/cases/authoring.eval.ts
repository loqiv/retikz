import type { FunctionBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof FunctionBlockSchema>> = [
  {
    id: 'functionBlock-fields',
    task: '函数 find，形参简写 x，返回单个可选字段 data，标识 out，类型 T。正文一节，节标识 flow，标题 main，节内含标识 check、标签 k、值 v 的横排字段。',
    expected: {
      namespace: 'standard',
      type: 'functionBlock',
      name: 'find',
      params: ['x'],
      returns: { fields: [{ name: 'data', id: 'out', type: 'T', optional: true }] },
      body: {
        sections: [{ id: 'flow', title: 'main', items: [{ id: 'check', label: 'k', value: 'v', direction: 'row' }] }],
      },
    },
    wrong: { returns: 'T' },
  },

  {
    id: 'functionBlock-result',
    task: '函数 split，泛型字符串 T，参数先简写 x，再可选 n（标识 count、类型 number、默认值2），返回字段 left 和 right，类型都是 T。正文用混合列表，依次为字符串 start、横排字段 k 值 v、原点文字节点 A。',
    expected: {
      namespace: 'standard',
      type: 'functionBlock',
      name: 'split',
      templates: ['T'],
      params: ['x', { name: 'n', id: 'count', type: 'number', optional: true, defaultValue: 2 }],
      returns: {
        fields: [
          { name: 'left', type: 'T' },
          { name: 'right', type: 'T' },
        ],
      },
      body: ['start', { label: 'k', value: 'v', direction: 'row' }, { type: 'node', position: [0, 0], text: 'A' }],
    },
    wrong: { params: ['n', 'x'] },
  },
  {
    id: 'functionBlock-sections',
    task: '函数 f，分组正文仅一节，标识 b，标题 Run 且显式显示，脚注 F，字段纵排，仅有无标签字段值 go。返回文本对象 R 标识 r。',
    expected: {
      namespace: 'standard',
      type: 'functionBlock',
      name: 'f',
      body: {
        sections: [
          {
            id: 'b',
            title: 'Run',
            hideTitle: false,
            footnote: 'F',
            fieldDirection: 'column',
            items: [{ value: 'go' }],
          },
        ],
      },
      returns: { id: 'r', text: 'R' },
    },
    wrong: { returns: 'R' },
    mustOmit: ['sectionIds.body'],
  },
  {
    id: 'functionBlock-text',
    task: '函数 g，正文字符串 read，返回字符串 X。',
    expected: { namespace: 'standard', type: 'functionBlock', name: 'g', body: 'read', returns: 'X' },
    wrong: { body: ['read'] },
  },
];
