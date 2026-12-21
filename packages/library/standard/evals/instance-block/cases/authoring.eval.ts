import type { InstanceBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof InstanceBlockSchema>> = [
  {
    id: 'instanceBlock-construct',
    task: '实例 c，公共构造调用标识 make，参数 n 可选，类型 number，默认值3。',
    expected: {
      namespace: 'standard',
      type: 'instanceBlock',
      name: 'c',
      constructors: [
        {
          id: 'make',
          visibility: 'public',
          params: [{ name: 'n', optional: true, type: 'number', defaultValue: 3 }],
        },
      ],
    },
    wrong: {
      constructors: [
        {
          id: 'make',
          visibility: 'private',
          params: [{ name: 'n', optional: true, type: 'number', defaultValue: 3 }],
        },
      ],
    },
  },
  {
    id: 'instanceBlock-short',
    task: '实例 c，属性列表只放简写字符串 x，方法 f 用对象显式注明为公共。',
    expected: {
      namespace: 'standard',
      type: 'instanceBlock',
      name: 'c',
      attributes: ['x'],
      methods: [{ name: 'f', visibility: 'public' }],
    },
    wrong: { attributes: [{ name: 'x' }] },
  },

  {
    id: 'instanceBlock-state',
    task: '实例 c，类 C，构造调用用字符串 C(1)，属性 n 数值1，方法字符串 run，隐藏可见性。',
    expected: {
      namespace: 'standard',
      type: 'instanceBlock',
      name: 'c',
      className: 'C',
      constructors: ['C(1)'],
      attributes: [{ name: 'n', value: 1 }],
      methods: ['run'],
      showVisibility: false,
    },
    wrong: { className: 'D' },
  },
  {
    id: 'instanceBlock-actual',
    task: '实例 pair，泛型绑定字符串 T=string，属性 value 为字符串 ok。',
    expected: {
      namespace: 'standard',
      type: 'instanceBlock',
      name: 'pair',
      templates: ['T=string'],
      attributes: [{ name: 'value', value: 'ok' }],
    },
    wrong: { attributes: [{ name: 'value', value: true }] },
  },
];
