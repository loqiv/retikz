import type { BlockFieldSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockFieldSchema>> = [
  {
    id: 'blockField-ports',
    task: '字段标识 score，横排，列权重1比3，左锚外扩2右锚外扩5。标签字符串 X，值为文字色 blue 的文本对象 Y。',
    expected: {
      namespace: 'standard',
      type: 'blockField',
      id: 'score',
      direction: 'row',
      columnRatio: [1, 3],
      anchorOutset: { left: 2, right: 5 },
      label: 'X',
      value: { text: 'Y', style: { textColor: 'blue' } },
    },
    wrong: { anchorOutset: { left: 5, right: 2 } },
  },
  {
    id: 'blockField-vertical',
    task: '字段上下排，标签为文本对象 X，值为字符串 V。',
    expected: { namespace: 'standard', type: 'blockField', direction: 'column', label: { text: 'X' }, value: 'V' },
    wrong: { direction: 'row' },
  },
  {
    id: 'blockField-bare',
    task: '仅给字段字符串值 V。',
    expected: { namespace: 'standard', type: 'blockField', value: 'V' },
    wrong: { value: 'X' },
    mustOmit: ['label'],
  },
];
