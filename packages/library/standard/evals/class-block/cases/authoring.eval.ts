import type { ClassBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof ClassBlockSchema>> = [
  {
    id: 'classBlock-static',
    task: '类 Box。静态私有可选属性 count，标识 c，类型 number，初值0；静态公共方法 make，标识 m，返回 Box，唯一参数 n 可选，类型 number，默认值1。构造签名用字符串 Box()。',
    expected: {
      namespace: 'standard',
      type: 'classBlock',
      name: 'Box',
      staticAttributes: [{ name: 'count', visibility: 'private', optional: true, id: 'c', type: 'number', value: 0 }],
      staticMethods: [
        {
          name: 'make',
          visibility: 'public',
          id: 'm',
          returns: 'Box',
          params: [{ name: 'n', type: 'number', optional: true, defaultValue: 1 }],
        },
      ],
      constructor: ['Box()'],
    },
    wrong: { staticMethods: ['make'] },
  },
  {
    id: 'classBlock-sections',
    task: '类 C，构造区含字符串 C(x)，区标识 ctor，区标题 Init，脚注 F，区字段上下排。',
    expected: {
      namespace: 'standard',
      type: 'classBlock',
      name: 'C',
      constructor: ['C(x)'],
      sectionIds: { constructor: 'ctor' },
      sectionTitles: { constructor: 'Init' },
      sectionFootnotes: { constructor: 'F' },
      sectionFieldDirections: { constructor: 'column' },
    },
    wrong: { sectionFieldDirections: { constructor: 'row' } },
  },

  {
    id: 'classBlock-ctor',
    task: '类 C，显式显示可见性。私有属性 x，静态属性字符串 count，公共方法 f，静态方法字符串 make。受保护的构造重载标识 init，参数 n 类型 number，默认值0。构造区标题 Init。',
    expected: {
      namespace: 'standard',
      type: 'classBlock',
      name: 'C',
      showVisibility: true,
      attributes: [{ name: 'x', visibility: 'private' }],
      staticAttributes: ['count'],
      methods: [{ name: 'f', visibility: 'public' }],
      staticMethods: ['make'],
      constructor: [{ id: 'init', visibility: 'protected', params: [{ name: 'n', type: 'number', defaultValue: 0 }] }],
      sectionTitles: { constructor: 'Init' },
    },
    wrong: { showVisibility: false },
  },
  {
    id: 'classBlock-bare',
    task: '类 Base，明确关闭可见性标记，省略构造重载。',
    expected: { namespace: 'standard', type: 'classBlock', name: 'Base', showVisibility: false },
    wrong: { showVisibility: true },
    mustOmit: ['constructor'],
  },
];
