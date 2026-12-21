import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'cross-1',
    task: '所有臂统一粗 2、伸出 9，各用单个数。',
    expected: {
      width: 2,
      height: 9,
    },
  },
  {
    id: 'cross-partial',
    task: '所有臂粗 2，伸出基准 6，竖向改为 8，仅上臂再改为 10；其余臂沿用分层设置，不逐边展开。',
    expected: { width: 2, height: { default: 6, vertical: 8, top: 10 } },
    mustOmit: ['height.bottom', 'height.left', 'height.right'],
    counterexample: {
      expected: { width: 2, height: { default: 6, horizontal: 8, top: 10 } },
      reason: '把竖向覆盖写到了横向',
    },
  },
  {
    id: 'cross-2',
    task: '保留分层配置：粗细基准 3、水平 4、垂直 5；伸出基准 8、水平 9、垂直 10，上右下左分别覆盖为 11、12、13、14。',
    expected: {
      width: {
        default: 3,
        horizontal: 4,
        vertical: 5,
      },
      height: {
        default: 8,
        horizontal: 9,
        vertical: 10,
        top: 11,
        right: 12,
        bottom: 13,
        left: 14,
      },
    },
  },
];
