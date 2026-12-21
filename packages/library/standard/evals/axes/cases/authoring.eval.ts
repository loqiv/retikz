import type { AxesSchema } from '@retikz/standard/presentation';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof AxesSchema>> = [
  {
    id: 'axes-details',
    task: '原点用字符串 O 标注。横轴长度单值60，轴线两端带箭头，共用比例1.5，负端宽8，正端长10。负半轴上每20画负侧刻度，长4、描边 blue，其中 -20 处标字符串 A，间距2。轴名 t 用文字色 red 的对象写在正端。纵轴单值40，轴线显式无箭头，双侧刻度在两个半轴上每10画一条，关闭刻度文字。',
    expected: {
      namespace: 'standard',
      type: 'axes',
      origin: { label: 'O' },
      x: {
        extent: 60,
        line: { arrows: 'both', arrowDetail: { scale: 1.5, start: { width: 8 }, end: { length: 10 } } },
        ticks: {
          source: { kind: 'spacing', spacing: 20, extent: 'negative' },
          side: 'negative',
          length: 4,
          style: { stroke: 'blue' },
          labels: { entries: [{ value: -20, text: 'A' }], offset: 2 },
        },
        label: { text: 't', end: 'positive', style: { textColor: 'red' } },
      },
      y: {
        extent: 40,
        line: { arrows: 'none' },
        ticks: { source: { kind: 'spacing', spacing: 10, extent: 'both' }, side: 'both', labels: false },
      },
    },
    wrong: {
      x: {
        extent: 60,
        line: { arrows: 'both', arrowDetail: { scale: 1.5, start: { length: 10 }, end: { width: 8 } } },
        ticks: {
          source: { kind: 'spacing', spacing: 20, extent: 'negative' },
          side: 'negative',
          length: 4,
          style: { stroke: 'blue' },
          labels: { entries: [{ value: -20, text: 'A' }], offset: 2 },
        },
        label: { text: 't', end: 'positive', style: { textColor: 'red' } },
      },
    },
  },
  {
    id: 'axes-positive',
    task: '横纵轴均为单值50。横轴显式指定正端箭头，纵轴沿用默认轴线策略，不另作配置。',
    expected: {
      namespace: 'standard',
      type: 'axes',
      x: { extent: 50, line: { arrows: 'positive' } },
      y: { extent: 50 },
    },
    wrong: { x: { extent: 50, line: { arrows: 'negative' } } },
  },

  {
    id: 'axes-signed',
    task: '原点(100,80)，标 O，偏移5，文字色 #475569。横轴负40正60，轴线只向负端加箭头，网格间隔20偏移5；分别将轴线和网格线的描边覆写为 red 和 gray，不改主色；只在正半轴每20设正侧刻度，20处标字符串1，文字色 blue、字号12；负端标 t 偏移10。纵轴范围单值60，隐藏轴线、网格和轴名，按 -20、20、40 设刻度，端点间隔0，40处标字符串2。',
    expected: {
      namespace: 'standard',
      type: 'axes',
      origin: { position: [100, 80], label: { text: 'O', offset: 5, style: { textColor: '#475569' } } },
      x: {
        extent: { negative: 40, positive: 60 },
        line: { arrows: 'negative', style: { stroke: 'red' } },
        grid: { spacing: 20, offset: 5, style: { stroke: 'gray' } },
        ticks: {
          source: { kind: 'spacing', spacing: 20, extent: 'positive' },
          side: 'positive',
          labels: { entries: [{ value: 20, text: '1' }], style: { textColor: 'blue', font: { size: 12 } } },
        },
        label: { text: 't', end: 'negative', offset: 10 },
      },
      y: {
        extent: 60,
        line: false,
        grid: false,
        ticks: {
          source: { kind: 'values', values: [-20, 20, 40] },
          endpointGap: 0,
          labels: { entries: [{ value: 40, text: '2' }] },
        },
        label: false,
      },
    },
    wrong: { y: { extent: 60, line: false, grid: false, ticks: false, label: false } },
  },
  {
    id: 'axes-bare',
    task: '原点为(0,0)，显式关闭原点标注，横纵轴单值范围为80和50，轴名用字符串 x 和 y，关闭两轴刻度。',
    expected: {
      namespace: 'standard',
      type: 'axes',
      origin: { position: [0, 0], label: false },
      x: { extent: 80, label: 'x', ticks: false },
      y: { extent: 50, label: 'y', ticks: false },
    },
    wrong: { x: { extent: 50, label: 'x', ticks: false } },
  },
];
