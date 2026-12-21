import type { input } from 'zod';

import type { OverlayLayoutSchema } from '../../../src';
import type { LayoutCase } from '../../create-suite';

const base = { namespace: 'layout', type: 'overlay' } as const;
const badge = { kind: 'overlay', child: { type: 'node', text: 'B', position: [0, 0] } } as const satisfies NonNullable<
  input<typeof OverlayLayoutSchema>['children']
>[number];
const placement = { kind: 'positioned', at: { x: 40, y: 10 }, self: 'top-right', width: 16, height: 8 } as const;
const pinned = { ...badge, placement, offset: { x: -2, y: 3 } };
export const cases: Array<LayoutCase<input<typeof OverlayLayoutSchema>>> = [
  {
    id: 'O13',
    optionalDefaults: ['zero-offset-y'],
    task: '叠层越界绘制仍然可见，显式保存该策略。原点文字 B 是装饰层，按容器对齐但不要撑大容器；按末行基线对齐后仅横向平移 4，不改变垂直位置。',
    expected: {
      ...base,
      overflow: 'visible',
      children: [{ ...badge, alignSelf: 'last-baseline', sizeParticipation: 'exclude', offset: { x: 4 } }],
    },
    wrong: { overflow: 'clip' },
  },
  {
    id: 'O14',
    task: '叠层越界绘制要裁掉。原点文字 B 定位在内容区负坐标 (-4,-2)，用默认中心锚点，不贡献容器尺寸。不要通过移动容器或改变绘制层级实现。',
    expected: {
      ...base,
      overflow: 'clip',
      children: [{ ...badge, placement: { kind: 'positioned', at: { x: -4, y: -2 } }, sizeParticipation: 'exclude' }],
    },
    wrong: { overflow: 'visible' },
  },
  {
    id: 'O01',
    task: '叠层中的原点文字节点 B 占 16×8 的槽。将槽的右上角放到距内容区起点 (40,10) 处，定位后再平移 (-2,3)，保留这两个步骤。',
    expected: { ...base, children: [pinned] },
    wrong: { children: [{ ...pinned, placement: { ...placement, at: { x: 38, y: 13 } }, offset: { x: 0, y: 0 } }] },
  },
  {
    id: 'O02',
    task: '叠层宽 80，内距统一写作 6。默认各项水平靠末端、垂直按末行基线对齐。将原点文字节点 B 以中心锚点定位在 (12,10)，不覆写锚点；仅此项垂直改为居中，水平沿用容器。',
    expected: {
      ...base,
      size: { x: { kind: 'fixed', value: 80 } },
      padding: 6,
      justifyItems: 'end',
      alignItems: 'last-baseline',
      children: [{ ...badge, placement: { kind: 'positioned', at: { x: 12, y: 10 } }, alignSelf: 'center' }],
    },
    wrong: { justifyItems: 'center' },
  },
  {
    id: 'O03',
    task: '叠层中依次放入两个原点文字节点 B。底图子项键为 base；标记子项键为 mark，明确采用容器对齐而非坐标定位，水平靠末端、垂直按首行基线。标记不撑大容器，绘制层级为 4。',
    expected: {
      ...base,
      children: [
        { ...badge, key: 'base' },
        {
          ...badge,
          key: 'mark',
          placement: { kind: 'aligned' },
          justifySelf: 'end',
          alignSelf: 'first-baseline',
          sizeParticipation: 'exclude',
          zIndex: 4,
        },
      ],
    },
    wrong: {
      children: [
        { ...badge, key: 'base', sizeParticipation: 'exclude' },
        {
          ...badge,
          key: 'mark',
          placement: { kind: 'aligned' },
          justifySelf: 'end',
          alignSelf: 'first-baseline',
          zIndex: 4,
        },
      ],
    },
  },
  {
    id: 'O04',
    optionalDefaults: ['empty-children'],
    task: '空叠层，只关闭指针命中，不要改变布局参与方式。',
    expected: { ...base, pointerEvents: 'none' },
    wrong: { paintOnly: true },
  },
  {
    id: 'O15',
    exactInput: true,
    task: '将给定的子图元 {"type":"node","text":"B","position":[0,0]} 原样放入叠层，保留所有显式字段。只把该子项的绘制层级设为 2，不补容器或子项默认值。',
    expected: { ...base, children: [{ ...badge, zIndex: 2 }] },
    wrong: { children: [{ kind: 'overlay', child: { type: 'node', text: 'B' }, zIndex: 2 }] },
  },
  {
    id: 'O06',
    task: '叠层中放入给定的子图元 {"namespace":"layout","type":"flex","size":{"x":{"kind":"fixed","value":24}}}，原样保留，不展开默认值。四周外距属于叠层子项：上下 3、左右 2，用两个轴分别指定；不要改容器内距或把子图元宽度移到外层。',
    expected: {
      ...base,
      children: [
        {
          kind: 'overlay',
          margin: { x: 2, y: 3 },
          child: { namespace: 'layout', type: 'flex', size: { x: { kind: 'fixed', value: 24 } } },
        },
      ],
    },
    wrong: { size: { x: { kind: 'fixed', value: 24 } } },
  },
  {
    id: 'O05',
    task: '叠层中原点文字节点 B 的子项键为 stamp，按默认中心锚点定位于 (6,9)，在槽内水平靠起点；绘制层级 -1 且明确参与容器固有尺寸。外距用单一值 2。',
    expected: {
      ...base,
      children: [
        {
          ...badge,
          key: 'stamp',
          placement: { kind: 'positioned', at: { x: 6, y: 9 } },
          justifySelf: 'start',
          zIndex: -1,
          sizeParticipation: 'include',
          margin: 2,
        },
      ],
    },
    wrong: {
      children: [
        {
          ...badge,
          key: 'stamp',
          placement: { kind: 'positioned', at: { x: 9, y: 6 } },
          justifySelf: 'start',
          zIndex: -1,
          sizeParticipation: 'include',
          margin: 2,
        },
      ],
    },
  },
];

const anchors = [
  ['左上角', 'top-left'],
  ['上边中点', 'top'],
  ['左边中点', 'left'],
  ['中心', 'center'],
  ['右边中点', 'right'],
  ['左下角', 'bottom-left'],
  ['下边中点', 'bottom'],
  ['右下角', 'bottom-right'],
  ['按比例从左上角量取宽的四分之一、高的四分之三处', { kind: 'fraction', x: 0.25, y: 0.75 }],
  ['从左上角量取局部坐标 (-2,3) 处', { kind: 'position', x: -2, y: 3 }],
] as const;
for (const [index, [name, self]] of anchors.entries()) {
  cases.push({
    id: 'O-self-' + index,
    task: `叠层里原点文字节点 B 占 16×8 的槽。把槽的${name}放在内容区 (40,10)，显式写出自身支点，命名锚点用名称，不另加平移。`,
    expected: { ...base, children: [{ ...badge, placement: { ...placement, self } }] },
    wrong: {
      children: [
        {
          ...badge,
          placement: {
            ...placement,
            self: typeof self === 'string' ? placement.self : { ...self, x: self.y, y: self.x },
          },
        },
      ],
    },
  });
}
