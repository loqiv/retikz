import type { JsonObject } from '@retikz/foundation';

import type { SchemaEvalCase } from '../../../../../../scripts/evals';

/** 保留作者的原始 JSON，让判分器区分显式配置与解析时补出的默认值。 */
export type PlotCase = SchemaEvalCase<JsonObject>;
const base = { namespace: 'plot', type: 'plot', data: { reference: 'orders' } } as const;
const position = { x: { field: 'day' }, y: { field: 'sales' } };
const point = { type: 'point', encodings: { position } } as const;
const cartesian = { type: 'cartesian2D' } as const;
const common = '引用外部订单集 orders，画二维直角坐标图，横向取 day，纵向取 sales。不声明比例尺。';
const normalized = { operation: { kind: 'normalize', params: { field: 'sales', as: 'share' } } };
const share = { type: 'point', encodings: { position: { x: { field: 'day' }, y: { field: 'share' } } } };
const scopeTask = common + '画两层散点，第二层纵向改取 share。把 sales 归一化到 share，';
const views = [
  { id: 'a', coordinate: cartesian },
  { id: 'b', coordinate: cartesian },
];
const compositionTask =
  '引用 orders，声明组合视图 a、b，均为二维直角坐标，默认 a。不声明比例尺。在横向 day、纵向 sales 处画点，同时添加横轴。';
const paddingTask = '引用 orders，画二维直角散点，横向 day 用名为 d 的线性尺，纵向 sales 用默认尺。';
const stylesTask = common + '画一层散点，图表标识为 summary，宽 480 高 240，';
export const pairs: Array<[PlotCase, PlotCase]> = [
  [
    {
      id: 'P01',
      task: common + '画散点，点半径固定为 4。',
      expected: { ...base, scales: [], coordinate: cartesian, marks: [{ ...point, properties: { size: 4 } }] },
    },
    {
      id: 'P02',
      task: common + '画散点，按字段 amount 映射点大小。',
      expected: {
        ...base,
        scales: [],
        coordinate: cartesian,
        marks: [{ type: 'point', encodings: { position, size: 'amount' } }],
      },
    },
  ],
  [
    {
      id: 'P03',
      task: common + '绘制折线，按 rank 连接。',
      expected: {
        ...base,
        scales: [],
        coordinate: cartesian,
        marks: [{ type: 'path', encodings: { position, order: 'rank' } }],
      },
    },
    {
      id: 'P04',
      task: common + '按 rank 分成多条折线，保留行顺序。',
      expected: {
        ...base,
        scales: [],
        coordinate: cartesian,
        marks: [{ type: 'path', encodings: { position, series: 'rank' } }],
      },
    },
  ],
  [
    {
      id: 'P05',
      task: common + '绘制区间柱，仅添加横轴，隐藏网格，保留默认刻度标签。',
      expected: {
        ...base,
        scales: [],
        coordinate: cartesian,
        marks: [{ type: 'interval', encodings: { position } }],
        guides: [{ type: 'axis', dimension: 'x', grid: false }],
      },
    },
    {
      id: 'P06',
      task: common + '绘制区间柱，仅添加横轴，隐藏刻度标签，让主题决定网格。',
      expected: {
        ...base,
        scales: [],
        coordinate: cartesian,
        marks: [{ type: 'interval', encodings: { position } }],
        guides: [{ type: 'axis', dimension: 'x', tickLabels: false }],
      },
    },
  ],
  [
    {
      id: 'P07',
      task: '引用 orders，只取 day，在竖直的一维直线上画点，不声明比例尺。',
      expected: {
        ...base,
        scales: [],
        coordinate: { type: 'cartesian1D', orientation: 'vertical' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'day' } } } }],
      },
    },
    {
      id: 'P08',
      task: '引用 orders，只取 day，在可用半径一半的一维圆周上画点，不声明比例尺。',
      expected: {
        ...base,
        scales: [],
        coordinate: { type: 'polar1D', radius: 0.5 },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'day' } } } }],
      },
    },
  ],
  [
    {
      id: 'P09',
      task: '引用 orders，在二维极坐标中画点，day 决定角度，sales 决定半径。依次声明名为 a、b 的线性尺，分别用于角度和半径。',
      expected: {
        ...base,
        scales: [
          { name: 'a', type: 'linear' },
          { name: 'b', type: 'linear' },
        ],
        coordinate: { type: 'polar2D', angle: 'a', radius: 'b' },
        marks: [point],
      },
    },
    {
      id: 'P10',
      task: '引用 orders，在二维极坐标中画点，day 决定角度，sales 决定半径。依次声明名为 a、b 的线性尺，分别用于半径和角度。',
      expected: {
        ...base,
        scales: [
          { name: 'a', type: 'linear' },
          { name: 'b', type: 'linear' },
        ],
        coordinate: { type: 'polar2D', angle: 'b', radius: 'a' },
        marks: [point],
      },
    },
  ],
  [
    {
      id: 'P11',
      task: scopeTask + '在整图开始时处理所有层的数据。',
      expected: { ...base, coordinate: cartesian, scales: [], transform: [normalized], marks: [point, share] },
    },
    {
      id: 'P12',
      task: scopeTask + '只处理第二层的数据。',
      expected: { ...base, coordinate: cartesian, scales: [], marks: [point, { ...share, transforms: [normalized] }] },
    },
  ],
  [
    {
      id: 'P13',
      task: compositionTask + '只有点使用 b，轴使用默认视图。',
      expected: {
        ...base,
        scales: [],
        composition: { defaultView: 'a', views },
        marks: [{ ...point, coordinateView: 'b' }],
        guides: [{ type: 'axis', dimension: 'x' }],
      },
    },
    {
      id: 'P14',
      task: compositionTask + '只有轴使用 b，点使用默认视图。',
      expected: {
        ...base,
        scales: [],
        composition: { defaultView: 'a', views },
        marks: [point],
        guides: [{ type: 'axis', dimension: 'x', coordinateView: 'b' }],
      },
    },
  ],
  [
    {
      id: 'P15',
      task: paddingTask + '在横轴比例尺显式将两端留白设为数字零。',
      expected: {
        ...base,
        coordinate: { ...cartesian, x: 'd' },
        scales: [{ type: 'linear', name: 'd', domainPadding: 0 }],
        marks: [point],
      },
    },
    {
      id: 'P16',
      task: paddingTask + '只关闭点图层对自动留白的贡献，保持尺度默认。',
      expected: {
        ...base,
        coordinate: { ...cartesian, x: 'd' },
        scales: [{ type: 'linear', name: 'd' }],
        marks: [{ ...point, properties: { autoPadding: false } }],
      },
    },
  ],
  [
    {
      id: 'P17',
      task: stylesTask + '将整图的系列默认色板设为只有 #0f766e 一种颜色。',
      expected: {
        ...base,
        id: 'summary',
        width: 480,
        height: 240,
        coordinate: cartesian,
        scales: [],
        defaultPlot: { palette: { series: ['#0f766e'] } },
        marks: [point],
      },
    },
    {
      id: 'P18',
      task: stylesTask + '只将点的填充色固定为 #0f766e。',
      expected: {
        ...base,
        id: 'summary',
        width: 480,
        height: 240,
        coordinate: cartesian,
        scales: [],
        marks: [{ ...point, properties: { fill: '#0f766e' } }],
      },
    },
  ],
  [
    {
      id: 'P19',
      task: common + '画散点，让整张图只参与绘制，不发布名称和布局贡献。',
      expected: { ...base, scales: [], coordinate: cartesian, paintOnly: true, marks: [point] },
    },
    {
      id: 'P20',
      task: common + '画散点，让整张图忽略指针命中，保留布局。',
      expected: { ...base, scales: [], coordinate: cartesian, pointerEvents: 'none', marks: [point] },
    },
  ],
];
export const plotCases = pairs.flat();
