import type { MatrixSchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof MatrixSchema>> = [
  {
    id: 'matrix-axes',
    task: '显式一行两列，第一格字符串 X，第二格标识 b、内容 B，局部圆角1、格宽24、内距0。仅显式格标识。标签文本 L，行距2列距3，默认格圆角4、内距2。行索引后置从1起，列索引前置用标签 A、B，文字色 red。',
    expected: {
      namespace: 'standard',
      type: 'matrix',
      label: { text: 'L' },
      layout: { gap: { row: 2, column: 3 } },
      defaultCell: { style: { cornerRadius: 4 }, layout: { padding: 2 } },
      items: [['X', { id: 'b', content: 'B', style: { cornerRadius: 1 }, layout: { width: 24, padding: 0 } }]],
      cellIdMode: 'explicit',
      index: {
        row: { position: 'after', start: 1 },
        column: { position: 'before', labels: ['A', 'B'], style: { textColor: 'red' } },
      },
    },
    wrong: { index: { row: false, column: true } },
  },
  {
    id: 'matrix-data',
    task: '标识 m 的矩阵按下标生成格标识。两行数据第一行1、2，第二行3、数组[4]，开启数据展开和索引。',
    expected: {
      namespace: 'standard',
      type: 'matrix',
      id: 'm',
      cellIdMode: 'index',
      data: [
        [1, 2],
        [3, [4]],
      ],
      dataExpand: true,
      index: true,
    },
    wrong: { dataExpand: false },
  },
  {
    id: 'matrix-counts',
    task: '两行三列空骨架，统一间隔5，行索引开列索引关。',
    expected: {
      namespace: 'standard',
      type: 'matrix',
      skeleton: { rows: 2, columns: 3 },
      layout: { gap: 5 },
      index: { row: true, column: false },
    },
    wrong: { skeleton: { rows: 3, columns: 2 } },
  },
  {
    id: 'matrix-labels',
    task: '一列两行标签骨架，从上到下是 C、D，不显示索引。',
    expected: { namespace: 'standard', type: 'matrix', skeleton: { labels: [['C'], ['D']] }, index: false },
    wrong: { skeleton: { labels: [['C', 'D']] } },
  },
  {
    id: 'matrix-expand',
    task: '原始矩阵一行两列，内容依次为对象（a 为 1）、数组 [2]，只展开对象。',
    expected: { namespace: 'standard', type: 'matrix', data: [[{ a: 1 }, [2]]], dataExpand: ['map'] },
    wrong: { dataExpand: ['array'] },
  },
];
