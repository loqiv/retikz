import type { IRTrackLayout } from '../../../src';
import type { LayoutCase } from '../../create-suite';
import { distributionIntent, alignmentIntent } from '../../intent';

// 分别检验物理轴分布、轨道与单槽、默认条目和单项覆盖，不能互换。
const choices = [
  ['T06', 'start', 'end', 'start', 'end', 'first-baseline', 'last-baseline'],
  ['T07', 'end', 'start', 'end', 'start', 'last-baseline', 'first-baseline'],
  ['T08', 'center', 'stretch', 'center', 'stretch', 'start', 'end'],
  ['T09', 'stretch', 'center', 'stretch', 'center', 'end', 'start'],
  ['T10', 'space-between', 'space-evenly', 'start', 'center', 'center', 'stretch'],
  ['T11', 'space-around', 'space-between', 'end', 'stretch', 'stretch', 'center'],
  ['T12', 'space-evenly', 'space-around', 'center', 'end', 'start', 'center'],
] as const;
export const policies: Array<LayoutCase<IRTrackLayout>> = choices.map(([id, x, y, track, slot, all, one]) => ({
  id,
  task: `配置多槽模板，水平余量${distributionIntent[x]}，垂直余量${distributionIntent[y]}。默认条目垂直${alignmentIntent[all]}，唯一条目改为${alignmentIntent[one]}。唯一轨道取自然宽度并水平${alignmentIntent[track]}，条目中仅放一个原点文字节点 A，槽内水平改为${alignmentIntent[slot]}。显式保存所有指定策略。`,
  expected: {
    namespace: 'layout',
    type: 'track',
    justifyContent: x,
    alignContent: y,
    alignItems: all,
    tracks: [{ size: { kind: 'content', mode: 'natural' }, justify: track }],
    children: [
      {
        kind: 'track',
        alignSelf: one,
        slots: [{ child: { type: 'node', position: [0, 0], text: 'A' }, justify: slot }],
      },
    ],
  },
  wrong: { justifyContent: y, alignContent: x },
}));
