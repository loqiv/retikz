import type { GridSchema } from '@retikz/standard/presentation';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof GridSchema>> = [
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
];
