import * as block from '../../../src/block';
import { subject } from '../../subject';

export const entitiesSuites = [
  subject(block.ObjectBlockSchema, [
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
  ]),
  subject(block.TypeBlockSchema, [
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
  ]),
  subject(block.ClassBlockSchema, [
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
        constructor: [
          { id: 'init', visibility: 'protected', params: [{ name: 'n', type: 'number', defaultValue: 0 }] },
        ],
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
  ]),
  subject(block.InstanceBlockSchema, [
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
  ]),
  subject(block.FunctionBlockSchema, [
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
  ]),
  subject(block.LogicBlockSchema, [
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
  ]),
  subject(block.PackageBlockSchema, [
    {
      id: 'packageBlock-entry',
      task: '包 lib，依赖字符串 dep，入口 ./ui 标识 ui、详情 view、纵排，子模块字符串 render，公开导出字符串 draw，入口区排在依赖区之前，按此列出两区。',
      expected: {
        namespace: 'standard',
        type: 'packageBlock',
        name: 'lib',
        dependencies: ['dep'],
        entries: [{ name: './ui', id: 'ui', value: 'view', direction: 'column' }],
        modules: ['render'],
        exports: ['draw'],
        sectionOrder: ['entries', 'dependencies'],
      },
      wrong: { sectionOrder: ['dependencies', 'entries'] },
    },
    {
      id: 'packageBlock-bare',
      task: '包 lib，仅明确无公开导出。',
      expected: { namespace: 'standard', type: 'packageBlock', name: 'lib', exports: [] },
      wrong: { exports: ['lib'] },
    },
  ]),
  subject(block.ModuleBlockSchema, [
    {
      id: 'moduleBlock-scope',
      task: '模块 ui，导入字符串 dep，子模块字符串 icons，公开 draw、详情 fn、横排，内部字符串 helper，隐藏内部区标题。',
      expected: {
        namespace: 'standard',
        type: 'moduleBlock',
        name: 'ui',
        imports: ['dep'],
        modules: ['icons'],
        exports: [{ name: 'draw', value: 'fn', direction: 'row' }],
        internals: ['helper'],
        hiddenSectionTitles: ['internals'],
      },
      wrong: { hiddenSectionTitles: ['exports'] },
    },
    {
      id: 'moduleBlock-exports',
      task: '模块 a，依次公开字符串 b、c，不列出内部实现。',
      expected: { namespace: 'standard', type: 'moduleBlock', name: 'a', exports: ['b', 'c'] },
      wrong: { exports: ['c', 'b'] },
      mustOmit: ['internals'],
    },
  ]),
];
