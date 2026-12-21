import type { StackSchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof StackSchema>> = [
  {
    id: 'stack-tips',
    task: '显式栈格内容字符串 A、标识 a，局部圆角1、格宽24。只设置输入箭头：整条路径的描边为 blue，仅将末端箭头放大到 2 倍，不单独指定尖端颜色。明确不交换两侧。',
    expected: {
      namespace: 'standard',
      type: 'stack',
      items: [{ id: 'a', content: 'A', style: { cornerRadius: 1 }, layout: { width: 24 } }],
      layout: { reverseArrows: false },
      arrow: { input: { style: { stroke: 'blue' }, arrowDetail: { scale: 2 } } },
    },
    wrong: { layout: { reverseArrows: true } },
  },

  {
    id: 'stack-ends',
    task: '从栈底到栈顶为字符串 A、B。标签文本 L，默认格圆角4、内距2，整体内距5，朝上、间距3，反转箭头。边框描边 blue，只显示输入箭头，显式关闭输出。',
    expected: {
      namespace: 'standard',
      type: 'stack',
      items: ['A', 'B'],
      label: { text: 'L' },
      defaultCell: { style: { cornerRadius: 4 }, layout: { padding: 2 } },
      padding: 5,
      layout: { direction: 'up', gap: 3, reverseArrows: true },
      border: { style: { stroke: 'blue' } },
      arrow: { input: true, output: false },
    },
    wrong: { arrow: { input: false, output: true } },
  },
  {
    id: 'stack-data',
    task: '向左，原始数据 0、假、空值，明确不展开，打开两端箭头，不画边框。',
    expected: {
      namespace: 'standard',
      type: 'stack',
      data: [0, false, null],
      dataExpand: false,
      layout: { direction: 'left' },
      arrow: true,
      border: false,
    },
    wrong: { data: [false, 0, null] },
  },
  {
    id: 'stack-labels',
    task: '向下，按 A、B 排标签骨架，打开边框，关闭两端箭头。',
    expected: {
      namespace: 'standard',
      type: 'stack',
      skeleton: { labels: ['A', 'B'] },
      border: true,
      arrow: false,
      layout: { direction: 'down' },
    },
    wrong: { border: false },
  },
  {
    id: 'stack-count',
    task: '向右，空格骨架数2，只将输出箭头的整条路径描边设为 blue，不单独指定尖端颜色。',
    expected: {
      namespace: 'standard',
      type: 'stack',
      skeleton: { count: 2 },
      layout: { direction: 'right' },
      arrow: { output: { style: { stroke: 'blue' } } },
    },
    wrong: { arrow: { input: { style: { stroke: 'blue' } } } },
  },
  {
    id: 'stack-expand',
    task: '从栈底到栈顶的原始数据为数组 [1] 和对象（b 为 2），只展开数组。',
    expected: { namespace: 'standard', type: 'stack', data: [[1], { b: 2 }], dataExpand: ['array'] },
    wrong: { dataExpand: false },
  },
];
