import type { ArraySchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof ArraySchema>> = [
  {
    id: 'array-index-style',
    task: '显式数组放一个内容为字符串 a 的对象格，格宽自动、高12，内距1，允许溢出。只给索引样式：颜色 blue、不透明度0.5，不影响格颜色。',
    expected: {
      namespace: 'standard',
      type: 'array',
      items: [{ content: 'a', layout: { width: 'auto', height: 12, padding: 1, overflow: 'visible' } }],
      index: { style: { color: 'blue', opacity: 0.5 } },
    },
    wrong: { index: { style: { color: 'blue', opacity: 1 } } },
  },

  {
    id: 'array-local',
    task: '显式数组，标签文本 L，按列排，间隔3，只用显式标识。默认格圆角6、blue 描边、宽按内容、高自动、内距2、裁剪。首格字符串 X，次格标识 a、内容原点文字节点 A，局部宽22、圆角2、描边 red。索引后置，从2起，文字色 blue、字号12。',
    expected: {
      namespace: 'standard',
      type: 'array',
      label: { text: 'L' },
      layout: { direction: 'column', gap: 3 },
      cellIdMode: 'explicit',
      defaultCell: {
        style: { stroke: 'blue', cornerRadius: 6 },
        layout: { width: 'content', height: 'auto', padding: 2, overflow: 'clip' },
      },
      items: [
        'X',
        {
          id: 'a',
          content: { type: 'node', position: [0, 0], text: 'A' },
          layout: { width: 22 },
          style: { stroke: 'red', cornerRadius: 2 },
        },
      ],
      index: { position: 'after', start: 2, style: { textColor: 'blue', font: { size: 12 } } },
    },
    wrong: { layout: { direction: 'row', gap: 3 } },
  },
  {
    id: 'array-strings',
    task: '显式字符串 A、B 同时用作标识，横排，索引前置，用标签 I、II。',
    expected: {
      namespace: 'standard',
      type: 'array',
      items: ['A', 'B'],
      cellIdMode: 'string',
      layout: { direction: 'row' },
      index: { position: 'before', labels: ['I', 'II'] },
    },
    wrong: { items: ['B', 'A'] },
  },
  {
    id: 'array-json',
    task: '数组标识 v，按下标生成格标识，输入数据为数字0、假、空值和数组[1]，仅展开数组，显式关闭索引显示。',
    expected: {
      namespace: 'standard',
      type: 'array',
      id: 'v',
      cellIdMode: 'index',
      data: [0, false, null, [1]],
      dataExpand: ['array'],
      index: false,
    },
    wrong: { dataExpand: false },
    mustOmit: ['items', 'skeleton'],
  },
  {
    id: 'array-count',
    task: '生成三个空格的骨架，开启索引。',
    expected: { namespace: 'standard', type: 'array', skeleton: { count: 3 }, index: true },
    wrong: { skeleton: { count: 2 } },
  },
  {
    id: 'array-labels',
    task: '只给数组骨架，标签顺序 A、B。',
    expected: { namespace: 'standard', type: 'array', skeleton: { labels: ['A', 'B'] } },
    wrong: { skeleton: { labels: ['B', 'A'] } },
  },
  {
    id: 'array-expand',
    task: '数组用原始数据，首项为对象（a 为数组 [1]）。显式启用所有嵌套展开。',
    expected: { namespace: 'standard', type: 'array', data: [{ a: [1] }], dataExpand: true },
    wrong: { dataExpand: ['map'] },
  },
];
