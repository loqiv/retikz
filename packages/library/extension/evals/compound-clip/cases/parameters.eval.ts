import type { Task } from '../../subject';

export const cases: Array<Task> = [
  {
    id: 'compound-nested',
    task: '外组按奇偶裁剪，嵌套子组的非零环绕配置仅按原样保存，不改变外层裁剪规则。子组只放一项已注册的 circle 操作，原样传递参数 cx=1、cy=2、r=4。',
    expected: {
      kind: 'compound',
      params: {
        fillRule: 'evenodd',
        children: [
          {
            kind: 'compound',
            params: { fillRule: 'nonzero', children: [{ kind: 'circle', params: { cx: 1, cy: 2, r: 4 } }] },
          },
        ],
      },
    },
  },
  {
    id: 'compound-clip-1',
    task: '组合两个矩形，按从左到右顺序，左上角分别 (0,0)、(5,0)，都宽 10 高 8；组合区域采用奇偶规则。',
    expected: {
      kind: 'compound',
      params: {
        children: [
          {
            kind: 'rect',
            params: {
              x: 0,
              y: 0,
              width: 10,
              height: 8,
            },
          },
          {
            kind: 'rect',
            params: {
              x: 5,
              y: 0,
              width: 10,
              height: 8,
            },
          },
        ],
        fillRule: 'evenodd',
      },
    },
  },
  {
    id: 'compound-clip-2',
    task: '组合两个矩形，按从左到右顺序，左上角分别 (0,0)、(5,0)，都宽 10 高 8；组合区域采用非零环绕规则。',
    expected: {
      kind: 'compound',
      params: {
        children: [
          {
            kind: 'rect',
            params: {
              x: 0,
              y: 0,
              width: 10,
              height: 8,
            },
          },
          {
            kind: 'rect',
            params: {
              x: 5,
              y: 0,
              width: 10,
              height: 8,
            },
          },
        ],
        fillRule: 'nonzero',
      },
    },
  },
];
