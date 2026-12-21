import type { BlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof BlockSchema>> = [
  {
    id: 'block-card',
    task: '卡片标识 user，强调色 blue，备注 N，内距4，圆角6，white 背景填充，red 边框描边，裁剪，固定宽120，间隙3，交叉轴居中，主轴靠前。唯一子项是头部，内含主标题 T。',
    expected: {
      namespace: 'standard',
      type: 'block',
      id: 'user',
      color: 'blue',
      note: 'N',
      padding: 4,
      cornerRadius: 6,
      background: { fill: 'white' },
      border: { stroke: 'red' },
      overflow: 'clip',
      size: { x: { kind: 'fixed', value: 120 } },
      gap: 3,
      alignItems: 'center',
      justifyContent: 'start',
      children: [
        {
          namespace: 'standard',
          type: 'blockHeader',
          children: [{ namespace: 'standard', type: 'blockTitle', text: 'T' }],
        },
      ],
    },
    wrong: { gap: 4 },
  },
  {
    id: 'block-empty',
    task: '明确声明空子列表的卡片，允许溢出。',
    expected: { namespace: 'standard', type: 'block', children: [], overflow: 'visible' },
    wrong: { overflow: 'clip' },
  },
];
