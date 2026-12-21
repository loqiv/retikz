import type { TreeSchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof TreeSchema>> = [
  {
    id: 'tree-nodes',
    task: '树向下生长，默认节点形状为圆，内距4。根内容 A、局部节点描边 red，唯一孩子是字符串 B。默认连线为 |-|，折点比例0.4，描边 blue。',
    expected: {
      namespace: 'standard',
      type: 'tree',
      layout: { direction: 'down' },
      defaultNode: { shape: 'circle', layout: { padding: 4 } },
      root: { content: 'A', node: { style: { stroke: 'red' } }, children: ['B'] },
      defaultConnection: { route: '|-|', fraction: 0.4, path: { style: { stroke: 'blue' } } },
    },
    wrong: { defaultConnection: false },
  },
  {
    id: 'tree-fold',
    task: '树根内容 R，唯一孩子字符串 B，默认连接用先竖后横的两段折线。',
    expected: {
      namespace: 'standard',
      type: 'tree',
      root: { content: 'R', children: ['B'] },
      defaultConnection: { route: '|-' },
    },
    wrong: { defaultConnection: { route: '-|' } },
  },

  {
    id: 'tree-recursive',
    task: '树标签文本 L，向右，层间距20，同级间距8。默认节点 blue 描边，默认连接先横后竖。根内容 R，子槽依次是空位、字符串 A、标识 b 内容 B 且隐藏入边的节点、内容 C 且入边为 -|- 折点比例0.2 的节点；最后节点还有字符串孩子 D。',
    expected: {
      namespace: 'standard',
      type: 'tree',
      label: { text: 'L' },
      layout: { direction: 'right', levelGap: 20, siblingGap: 8 },
      defaultNode: { style: { stroke: 'blue' } },
      defaultConnection: { route: '-|' },
      root: {
        content: 'R',
        children: [
          null,
          'A',
          { id: 'b', content: 'B', connection: false },
          { content: 'C', connection: { route: '-|-', fraction: 0.2 }, children: ['D'] },
        ],
      },
    },
    wrong: { layout: { direction: 'right', levelGap: 8, siblingGap: 20 } },
  },
  {
    id: 'tree-empty',
    task: '显式空树，关闭默认连接。',
    expected: { namespace: 'standard', type: 'tree', root: null, defaultConnection: false },
    wrong: { root: 'A' },
  },
  {
    id: 'tree-leaf',
    task: '字符串叶根 R，向上生长。',
    expected: { namespace: 'standard', type: 'tree', root: 'R', layout: { direction: 'up' } },
    wrong: { layout: { direction: 'down' } },
  },
  {
    id: 'tree-override',
    task: '向左生长，根标识 r，内容留空不写。其唯一子节点内容 X，局部描边 blue，入边直线、描边 red。',
    expected: {
      namespace: 'standard',
      type: 'tree',
      root: {
        id: 'r',
        children: [
          {
            content: 'X',
            node: { style: { stroke: 'blue' } },
            connection: { route: 'straight', path: { style: { stroke: 'red' } } },
          },
        ],
      },
      layout: { direction: 'left' },
    },
    wrong: { layout: { direction: 'right' } },
  },
];
