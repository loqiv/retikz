import * as presentation from '../../../src/presentation';
import { subject } from '../../subject';

export const presentationSuites = [
  subject(presentation.GridSchema, [
    {
      id: 'grid-polar',
      task: '用极坐标给中心：相对原点，角度30、半径40。宽20、高10，显式开启默认网格线。',
      expected: {
        namespace: 'standard',
        type: 'grid',
        bounds: { position: { angle: 30, radius: 40 }, width: 20, height: 10 },
        line: true,
      },
      wrong: { line: false },
    },

    {
      id: 'grid-split',
      task: '原点至(80,60)的网格，竖线间隔8，横线间隔6。边框向外留距2，线延伸，边框在后方。',
      expected: {
        namespace: 'standard',
        type: 'grid',
        bounds: { start: [0, 0], end: [80, 60] },
        line: { vertical: { spacing: 8 }, horizontal: { spacing: 6 } },
        border: { padding: 2, order: 'behind', extendLines: true },
      },
      wrong: { line: { vertical: { spacing: 6 }, horizontal: { spacing: 8 } } },
    },
    {
      id: 'grid-major',
      task: '中心(1,2)，宽80高60，共用线配置，间隔4，格点原点1，包含边界，描边 gray，每5格偏移2的主线描边 red。前方 blue 描边边框，不延伸线。',
      expected: {
        namespace: 'standard',
        type: 'grid',
        bounds: { position: [1, 2], width: 80, height: 60 },
        line: {
          spacing: 4,
          origin: 1,
          includeBoundary: true,
          style: { stroke: 'gray' },
          major: { every: 5, offset: 2, style: { stroke: 'red' } },
        },
        border: { order: 'front', extendLines: false, style: { stroke: 'blue' } },
      },
      wrong: { border: { order: 'behind', extendLines: false, style: { stroke: 'blue' } } },
    },
    {
      id: 'grid-border',
      task: '原点至(80,60)，显式不要网格线，仅保留默认边框对象。',
      expected: {
        namespace: 'standard',
        type: 'grid',
        bounds: { start: [0, 0], end: [80, 60] },
        line: false,
        border: {},
      },
      wrong: { line: true },
    },
  ]),
  subject(presentation.AxesSchema, [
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
  ]),
  subject(presentation.SurfaceSchema, [
    {
      id: 'surface-stroke',
      task: '只包裹原点文字节点 A，边框颜色 red、描边 blue、描边不透明度0.5，圆端、圆角连接，虚线间隔数组4、2，偏移1。',
      expected: {
        namespace: 'standard',
        type: 'surface',
        child: { type: 'node', position: [0, 0], text: 'A' },
        border: {
          color: 'red',
          stroke: 'blue',
          opacity: { stroke: 0.5 },
          lineCap: 'round',
          lineJoin: 'round',
          dashPattern: [4, 2],
          dashOffset: 1,
        },
      },
      wrong: { border: { stroke: 'blue' } },
    },

    {
      id: 'surface-clip',
      task: '给原点文字节点 A 加面板：内距4、裁剪、圆角3、背景填充 white 不透明度0.5、边框描边 red 宽2。',
      expected: {
        namespace: 'standard',
        type: 'surface',
        child: { type: 'node', position: [0, 0], text: 'A' },
        padding: 4,
        overflow: 'clip',
        cornerRadius: 3,
        background: { fill: 'white', opacity: 0.5 },
        border: { stroke: 'red', strokeWidth: 2 },
      },
      wrong: { overflow: 'visible' },
    },
    {
      id: 'surface-bare',
      task: '只包裹一个原点文字节点 B，明确允许溢出可见，省略背景和描边。',
      expected: {
        namespace: 'standard',
        type: 'surface',
        child: { type: 'node', position: [0, 0], text: 'B' },
        overflow: 'visible',
      },
      wrong: { child: { type: 'node', position: [0, 0], text: 'A' } },
      mustOmit: ['background', 'border'],
    },
  ]),
  subject(presentation.LegendSchema, [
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
  ]),
];
