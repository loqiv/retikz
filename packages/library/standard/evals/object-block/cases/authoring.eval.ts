import type { ObjectBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof ObjectBlockSchema>> = [
  {
    id: 'objectBlock-shell',
    task: '对象 X 只给强调色 blue 和备注 N。',
    expected: { namespace: 'standard', type: 'objectBlock', name: 'X', color: 'blue', note: 'N' },
    wrong: { color: 'red' },
  },

  {
    id: 'objectBlock-members',
    task: '对象 O，说明 D，泛型字符串 T，属性先字符串 id 再可选 n（类型 T，值为空值），方法先字符串 f 后 g（参数 x，返回 T）。方法区排最前、标识 m、标题 M、脚注 F、字段纵排，只隐藏属性区标题。',
    expected: {
      namespace: 'standard',
      type: 'objectBlock',
      name: 'O',
      description: 'D',
      templates: ['T'],
      attributes: ['id', { name: 'n', type: 'T', optional: true, value: null }],
      methods: ['f', { name: 'g', params: ['x'], returns: 'T' }],
      sectionOrder: ['methods'],
      sectionIds: { methods: 'm' },
      sectionTitles: { methods: 'M' },
      sectionFootnotes: { methods: 'F' },
      sectionFieldDirections: { methods: 'column' },
      hiddenSectionTitles: ['attributes'],
    },
    wrong: { sectionOrder: ['attributes'] },
  },
  {
    id: 'objectBlock-values',
    task: '对象 p，属性 x 的值为数字0，y 为假，按此顺序。',
    expected: {
      namespace: 'standard',
      type: 'objectBlock',
      name: 'p',
      attributes: [
        { name: 'x', value: 0 },
        { name: 'y', value: false },
      ],
    },
    wrong: {
      attributes: [
        { name: 'x', value: false },
        { name: 'y', value: 0 },
      ],
    },
  },
];
