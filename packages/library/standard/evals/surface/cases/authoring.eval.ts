import type { SurfaceSchema } from '@retikz/standard/presentation';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof SurfaceSchema>> = [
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
];
