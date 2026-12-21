import type { QueueSchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof QueueSchema>> = [
  {
    id: 'queue-tips',
    task: '显式队列格标识 b，内容字符串 B。局部圆角1、格宽24。只设置输出箭头：整条路径的描边为 red，仅将末端箭头放大到 1.5 倍，不单独指定尖端颜色。',
    expected: {
      namespace: 'standard',
      type: 'queue',
      items: [{ id: 'b', content: 'B', style: { cornerRadius: 1 }, layout: { width: 24 } }],
      arrow: { output: { style: { stroke: 'red' }, arrowDetail: { scale: 1.5 } } },
    },
    wrong: { arrow: { input: { style: { stroke: 'red' }, arrowDetail: { scale: 1.5 } } } },
  },

  {
    id: 'queue-ends',
    task: '从队首到队尾为字符串 A、B。标签文本 L，默认格圆角4、内距2，整体内距5，朝上、间距3。边框描边 blue，只显示输入箭头，显式关闭输出。',
    expected: {
      namespace: 'standard',
      type: 'queue',
      items: ['A', 'B'],
      label: { text: 'L' },
      defaultCell: { style: { cornerRadius: 4 }, layout: { padding: 2 } },
      padding: 5,
      layout: { direction: 'up', gap: 3 },
      border: { style: { stroke: 'blue' } },
      arrow: { input: true, output: false },
    },
    wrong: { arrow: { input: false, output: true } },
  },
  {
    id: 'queue-data',
    task: '向左，原始数据 0、假、空值，明确不展开，打开两端箭头，不画边框。',
    expected: {
      namespace: 'standard',
      type: 'queue',
      data: [0, false, null],
      dataExpand: false,
      layout: { direction: 'left' },
      arrow: true,
      border: false,
    },
    wrong: { data: [false, 0, null] },
  },
  {
    id: 'queue-labels',
    task: '向下，按 A、B 排标签骨架，打开边框，关闭两端箭头。',
    expected: {
      namespace: 'standard',
      type: 'queue',
      skeleton: { labels: ['A', 'B'] },
      border: true,
      arrow: false,
      layout: { direction: 'down' },
    },
    wrong: { border: false },
  },
  {
    id: 'queue-count',
    task: '向右，空格骨架数2，只将输出箭头的整条路径描边设为 blue，不单独指定尖端颜色。',
    expected: {
      namespace: 'standard',
      type: 'queue',
      skeleton: { count: 2 },
      layout: { direction: 'right' },
      arrow: { output: { style: { stroke: 'blue' } } },
    },
    wrong: { arrow: { input: { style: { stroke: 'blue' } } } },
  },
  {
    id: 'queue-expand',
    task: '按队首到队尾顺序提供原始数据：对象（a 为 1）、数组 [2]，仅展开映射。',
    expected: { namespace: 'standard', type: 'queue', data: [{ a: 1 }, [2]], dataExpand: ['map'] },
    wrong: { dataExpand: true },
  },
];
