import type { MapSchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof MapSchema>> = [
  {
    id: 'map-cells',
    task: '显式映射，标签文本 L，行距2列距3。默认格 blue 描边、圆角4、内距2、高自动、溢出裁剪，键宽20，值 red 描边。第一项键是标识 k、内容 X、局部圆角1、宽24、高12、允许溢出的格，值为字符串 Y。第二项字符串键 Z，值是内容为原点文字节点 A 的格。',
    expected: {
      namespace: 'standard',
      type: 'map',
      label: { text: 'L' },
      layout: { gap: { row: 2, column: 3 } },
      defaultCell: {
        layout: { padding: 2, height: 'auto', overflow: 'clip' },
        style: { stroke: 'blue', cornerRadius: 4 },
        key: { layout: { width: 20 } },
        value: { style: { stroke: 'red' } },
      },
      entries: [
        {
          key: {
            id: 'k',
            content: 'X',
            style: { cornerRadius: 1 },
            layout: { width: 24, height: 12, overflow: 'visible' },
          },
          value: 'Y',
        },
        { key: 'Z', value: { content: { type: 'node', position: [0, 0], text: 'A' } } },
      ],
    },
    wrong: { layout: { gap: { row: 3, column: 2 } } },
  },
  {
    id: 'map-json',
    task: '原始映射数据 a 对应含 n 为1的对象，b 对应数组[2]，只展开映射。',
    expected: { namespace: 'standard', type: 'map', data: { a: { n: 1 }, b: [2] }, dataExpand: ['map'] },
    wrong: { dataExpand: true },
  },
  {
    id: 'map-keys',
    task: '映射骨架键依次 a、b，统一间隙4。',
    expected: { namespace: 'standard', type: 'map', skeleton: { keys: ['a', 'b'] }, layout: { gap: 4 } },
    wrong: { skeleton: { keys: ['b', 'a'] } },
  },
  {
    id: 'map-expand',
    task: '映射原始数据中键 a 对应 [1]。显式关闭递归展开。',
    expected: { namespace: 'standard', type: 'map', data: { a: [1] }, dataExpand: false },
    wrong: { dataExpand: true },
  },
];
