import type { LegendSchema } from '@retikz/standard/presentation';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof LegendSchema>> = [
  {
    id: 'legend-end',
    task: '离散图例仅一项，键 a、样本为原点文字节点 A，样本末端对齐。',
    expected: {
      namespace: 'standard',
      type: 'legend',
      content: {
        kind: 'items',
        sampleAlign: 'end',
        items: [{ key: 'a', sample: { type: 'node', position: [0, 0], text: 'A' } }],
      },
    },
    wrong: {
      content: {
        kind: 'items',
        sampleAlign: 'start',
        items: [{ key: 'a', sample: { type: 'node', position: [0, 0], text: 'A' } }],
      },
    },
  },
  {
    id: 'legend-horizontal',
    task: '连续图例横排，样本原点文字节点 A，唯一刻度键 k 在四分之三处，不标文字。',
    expected: {
      namespace: 'standard',
      type: 'legend',
      content: {
        kind: 'ramp',
        direction: 'horizontal',
        sample: { type: 'node', position: [0, 0], text: 'A' },
        ticks: [{ key: 'k', offset: 0.75 }],
      },
    },
    wrong: {
      content: {
        kind: 'ramp',
        direction: 'vertical',
        sample: { type: 'node', position: [0, 0], text: 'A' },
        ticks: [{ key: 'k', offset: 0.75 }],
      },
    },
  },

  {
    id: 'legend-wrap',
    task: '所有文字均为原点节点。标题 T，标题间隔4，内容末端对齐，固定宽60，内距2，裁剪。离散图例横向换行，行距3列距5，样本间隙6，样本起点对齐。键 a 的样本 A 配标签 B，键 b 的样本 B 无标签。',
    expected: {
      namespace: 'standard',
      type: 'legend',
      title: { type: 'node', position: [0, 0], text: 'T' },
      titleGap: 4,
      contentAlign: 'end',
      size: { x: { kind: 'fixed', value: 60 } },
      padding: 2,
      overflow: 'clip',
      content: {
        kind: 'items',
        direction: 'horizontal',
        wrap: 'wrap',
        gap: { row: 3, column: 5 },
        sampleGap: 6,
        sampleAlign: 'start',
        items: [
          {
            key: 'a',
            sample: { type: 'node', position: [0, 0], text: 'A' },
            label: { type: 'node', position: [0, 0], text: 'B' },
          },
          { key: 'b', sample: { type: 'node', position: [0, 0], text: 'B' } },
        ],
      },
    },
    wrong: { contentAlign: 'start' },
  },
  {
    id: 'legend-column',
    task: '纵向不换行的离散图例，间隔3，样本居中，唯一项键 a，样本是原点文字节点 A。整体起点对齐。',
    expected: {
      namespace: 'standard',
      type: 'legend',
      contentAlign: 'start',
      content: {
        kind: 'items',
        direction: 'vertical',
        wrap: 'nowrap',
        gap: 3,
        sampleAlign: 'center',
        items: [{ key: 'a', sample: { type: 'node', position: [0, 0], text: 'A' } }],
      },
    },
    wrong: { contentAlign: 'end' },
  },
  {
    id: 'legend-ramp',
    task: '连续纵向图例，整体居中，样本是原点文字节点 A，间隙3。刻度键依次 lo、mid、hi，位于起点、四分之一、终点，仅中间标原点文字节点 B。',
    expected: {
      namespace: 'standard',
      type: 'legend',
      contentAlign: 'center',
      content: {
        kind: 'ramp',
        direction: 'vertical',
        sample: { type: 'node', position: [0, 0], text: 'A' },
        sampleGap: 3,
        ticks: [
          { key: 'lo', offset: 0 },
          { key: 'mid', offset: 0.25, label: { type: 'node', position: [0, 0], text: 'B' } },
          { key: 'hi', offset: 1 },
        ],
      },
    },
    wrong: { contentAlign: 'start' },
  },
];
