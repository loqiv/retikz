import type { ChainSchema } from '@retikz/standard/collection';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof ChainSchema>> = [
  {
    id: 'chain-cell',
    task: '单个显式链格，局部内距2、宽24、圆角1，描边 red，内容为原点文字节点 A。',
    expected: {
      namespace: 'standard',
      type: 'chain',
      items: [
        {
          kind: 'cell',
          layout: { padding: 2, width: 24 },
          style: { stroke: 'red', cornerRadius: 1 },
          content: { type: 'node', position: [0, 0], text: 'A' },
        },
      ],
    },
    wrong: { items: ['A'] },
  },
  {
    id: 'chain-bend',
    task: '显式链从 A 后分 B、C 两支汇入 D，各格用字符串，整体分支末端对齐，连接先竖后横。',
    expected: {
      namespace: 'standard',
      type: 'chain',
      items: ['A', { kind: 'parallel', branches: [{ items: ['B'] }, { items: ['C'] }] }, 'D'],
      layout: { branchAlign: 'end' },
      defaultConnection: { route: '|-' },
    },
    wrong: { defaultConnection: { route: '-|' } },
  },

  {
    id: 'chain-fork',
    task: '链标签文本 L，默认格宽自动、圆角4、内距2，向右，主间距12、支间距8，分支居中对齐，步进同步，短支靠前，自动连接、blue 描边。字符串 A 后分两支，上支 B 和 C，下支 D，再并入标识 e 内容 E 的显式格。分支局部改主间距6、支间距4、主支下标1、独立间隔、短支靠后，连接改为 -|-，折点比例0.3。',
    expected: {
      namespace: 'standard',
      type: 'chain',
      label: { text: 'L' },
      defaultCell: { style: { cornerRadius: 4 }, layout: { padding: 2, width: 'auto' } },
      layout: {
        direction: 'right',
        gap: 12,
        branchGap: 8,
        branchAlign: 'center',
        spacing: 'steps',
        justify: 'start',
      },
      defaultConnection: { route: 'auto', path: { style: { stroke: 'blue' } } },
      items: [
        'A',
        {
          kind: 'parallel',
          branches: [{ items: ['B', 'C'] }, { items: ['D'] }],
          layout: { gap: 6, branchGap: 4, branchAlign: { branch: 1 }, spacing: 'independent', justify: 'end' },
          defaultConnection: { route: '-|-', fraction: 0.3 },
        },
        { kind: 'cell', id: 'e', content: 'E' },
      ],
    },
    wrong: { defaultConnection: { route: 'straight', path: { style: { stroke: 'blue' } } } },
  },
  {
    id: 'chain-data',
    task: '向下链，原始数据为1、对象 x 为2；不展开。全局连接使用先横后竖的两段折线。',
    expected: {
      namespace: 'standard',
      type: 'chain',
      data: [1, { x: 2 }],
      dataExpand: false,
      layout: { direction: 'down' },
      defaultConnection: { route: '-|' },
    },
    wrong: { defaultConnection: { route: '|-' } },
  },
  {
    id: 'chain-branches',
    task: '链骨架从 A 分为 B 和 C 两支汇入 D。全局独立间距、支路起端对齐、短支居中，连接为直线。',
    expected: {
      namespace: 'standard',
      type: 'chain',
      skeleton: { items: ['A', { branches: [['B'], ['C']] }, 'D'] },
      layout: { spacing: 'independent', branchAlign: 'start', justify: 'center' },
      defaultConnection: { route: 'straight' },
    },
    wrong: { defaultConnection: { route: 'auto' } },
  },
  {
    id: 'chain-count',
    task: '链骨架仅保留三个空格。',
    expected: { namespace: 'standard', type: 'chain', skeleton: { count: 3 } },
    wrong: { skeleton: { count: 4 } },
  },
  {
    id: 'chain-labels',
    task: '线性链标签骨架依次 A、B，使用 |-| 连接，折点比例0.6。',
    expected: {
      namespace: 'standard',
      type: 'chain',
      skeleton: { labels: ['A', 'B'] },
      defaultConnection: { route: '|-|', fraction: 0.6 },
    },
    wrong: { defaultConnection: { route: '|-|', fraction: 0.4 } },
  },
  {
    id: 'chain-expand',
    task: '原始链数据依次为数组 [1]、对象（b 为 2），仅展开数组。',
    expected: { namespace: 'standard', type: 'chain', data: [[1], { b: 2 }], dataExpand: ['array'] },
    wrong: { dataExpand: true },
  },
];
