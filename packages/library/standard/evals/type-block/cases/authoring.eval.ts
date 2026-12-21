import type { TypeBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof TypeBlockSchema>> = [
  {
    id: 'typeBlock-alias',
    task: '类型别名 Key，定义表达式为 string | number，显示所有区标题。',
    expected: {
      namespace: 'standard',
      type: 'typeBlock',
      name: 'Key',
      definition: 'string | number',
      hiddenSectionTitles: false,
    },
    wrong: { definition: 'string' },
    mustOmit: ['attributes', 'methods'],
  },
  {
    id: 'typeBlock-shape',
    task: '结构类型 Box，泛型文本对象 T 的标识 t，属性 x 类型 T，方法 get 明确无参数、返回 T。',
    expected: {
      namespace: 'standard',
      type: 'typeBlock',
      name: 'Box',
      templates: [{ id: 't', text: 'T' }],
      attributes: [{ name: 'x', type: 'T' }],
      methods: [{ name: 'get', params: [], returns: 'T' }],
    },
    wrong: { methods: ['get'] },
    mustOmit: ['definition'],
  },
];
