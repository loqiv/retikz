import type { IRTrackLayout } from '../../../src';
import type { LayoutCase } from '../../create-suite';

const base = { namespace: 'layout', type: 'track' } as const;
const label = { type: 'node' as const, position: [0, 0] as [number, number], text: 'A' };
export const cases: Array<LayoutCase<IRTrackLayout>> = [
  {
    id: 'T01',
    task: '制作纵向条目列表，高度固定为 80，放不下就整项换列，每列独立对齐内容宽度。行距 2，列距 7，同项相邻槽相隔 4。越界裁剪。键 a 的条目外距统一 1，依次放裸原点文字节点 A、空槽、右对齐包装的原点文字节点 A。明确保留方向、折列和同步范围。',
    expected: {
      ...base,
      direction: 'vertical',
      wrap: 'wrap',
      trackScope: 'per-line',
      overflow: 'clip',
      size: { y: { kind: 'fixed', value: 80 } },
      gap: { row: 2, column: 7 },
      slotGap: 4,
      children: [{ kind: 'track', key: 'a', margin: 1, slots: [label, null, { child: label, justify: 'end' }] }],
    },
    wrong: { gap: { row: 7, column: 4 }, slotGap: 2 },
  },
  {
    id: 'T02',
    task: '水平单行，不换行，全容器同步槽宽，越界可见。显式写出这四项。行列统一间距 3。三个轨道依次用尺寸简写表示固定 12、最小内容宽、剩余空间两份。唯一条目放包装的空槽和裸原点文字节点 A，保留空槽的包装。',
    expected: {
      ...base,
      direction: 'horizontal',
      wrap: 'nowrap',
      trackScope: 'uniform',
      overflow: 'visible',
      gap: 3,
      tracks: [
        { kind: 'fixed', value: 12 },
        { kind: 'content', mode: 'minimum' },
        { kind: 'fraction', factor: 2 },
      ],
      children: [{ kind: 'track', slots: [{ child: null }, label] }],
    },
    wrong: { trackScope: 'per-line' },
  },
  {
    id: 'T03',
    task: '只声明三个轨道尺寸，全部用简写：自然内容；最小内容到自然内容；下限 4、上限为剩余空间 3 份。',
    expected: {
      ...base,
      tracks: [
        { kind: 'content', mode: 'natural' },
        { kind: 'minmax', min: { kind: 'content', mode: 'minimum' }, max: { kind: 'content', mode: 'natural' } },
        { kind: 'minmax', min: { kind: 'fixed', value: 4 }, max: { kind: 'fraction', factor: 3 } },
      ],
    },
    wrong: { tracks: [{ kind: 'content', mode: 'minimum' }] },
  },
  {
    id: 'T04',
    task: '轨道模板只列尺寸简写。第一轨的上下限是 0 和 50，第二轨从自然内容到最小内容，保留上下限顺序。',
    expected: {
      ...base,
      tracks: [
        { kind: 'minmax', min: { kind: 'fixed', value: 0 }, max: { kind: 'fixed', value: 50 } },
        { kind: 'minmax', min: { kind: 'content', mode: 'natural' }, max: { kind: 'content', mode: 'minimum' } },
      ],
    },
    wrong: { tracks: [{ kind: 'fixed', value: 50 }] },
  },
  {
    id: 'T05',
    task: '保留轨道尺寸的对象包装：首轨固定 14，次轨按最小内容宽度。只有一个条目，其唯一包装槽不覆盖水平对齐，放原点文字节点 A。',
    expected: {
      ...base,
      tracks: [{ size: { kind: 'fixed', value: 14 } }, { size: { kind: 'content', mode: 'minimum' } }],
      children: [{ kind: 'track', slots: [{ child: label }] }],
    },
    wrong: {
      tracks: [
        { kind: 'fixed', value: 14 },
        { kind: 'content', mode: 'minimum' },
      ],
    },
  },
  {
    id: 'T13',
    task: '用轨道对象包装四组上下限：最小内容到自然内容、自然内容到最小内容、固定2到固定8、固定1到剩余空间两份。唯一条目首槽直接放入给定子图元 {"namespace":"layout","type":"flex"}，原样保留，不包装、不补默认值。',
    expected: {
      ...base,
      tracks: [
        {
          size: {
            kind: 'minmax',
            min: { kind: 'content', mode: 'minimum' },
            max: { kind: 'content', mode: 'natural' },
          },
        },
        {
          size: {
            kind: 'minmax',
            min: { kind: 'content', mode: 'natural' },
            max: { kind: 'content', mode: 'minimum' },
          },
        },
        { size: { kind: 'minmax', min: { kind: 'fixed', value: 2 }, max: { kind: 'fixed', value: 8 } } },
        { size: { kind: 'minmax', min: { kind: 'fixed', value: 1 }, max: { kind: 'fraction', factor: 2 } } },
      ],
      children: [{ kind: 'track', slots: [{ namespace: 'layout', type: 'flex' }] }],
    },
    wrong: { children: [{ kind: 'track', slots: [{ child: { namespace: 'layout', type: 'flex' } }] }] },
  },
  {
    id: 'T14',
    task: '模板只设一轨，保留尺寸包装，剩余空间取三份。',
    expected: { ...base, tracks: [{ size: { kind: 'fraction', factor: 3 } }] },
    wrong: { tracks: [{ size: { kind: 'fixed', value: 3 } }] },
  },
  {
    id: 'T15',
    task: '两个轨道都只改水平对齐，第一轨靠右，第二轨居中。各轨沿用按位置推导的默认尺寸，不显式填写尺寸。不要添加条目。',
    expected: { ...base, tracks: [{ justify: 'end' }, { justify: 'center' }] },
    wrong: { tracks: [{ justify: 'end', size: { kind: 'content', mode: 'natural' } }, { justify: 'center' }] },
  },
  {
    id: 'T16',
    task: '条目从左到右排列，空间不足时整项换行；同一行里的不同条目也要各自按内容确定槽宽，不跨条目同步。显式保存方向、换行和宽度同步范围。只配置模板。',
    expected: { ...base, direction: 'horizontal', wrap: 'wrap', trackScope: 'per-line' },
    wrong: { trackScope: 'uniform' },
  },
];
