import type { MarkChannelDefinition } from '../../../contract';
import { ChannelDefinitionKind } from '../../../contract';
import { PlotMark } from '../../../schemas';
import { authoredMarkProperty } from '../../../shared';
import { resolveNumericChannel } from '../_shared';

/** 极坐标区间的径向位移，先按非负数值约束解析再由区间几何消费 */
export const intervalPullChannel: MarkChannelDefinition<number> = {
  channel: 'pull',
  kind: ChannelDefinitionKind.Mark,
  resolve: (context, mark) => {
    if (mark.type !== PlotMark.Interval) return undefined;
    const binding = mark.encodings?.pull;
    if (binding === undefined) return undefined;
    const fallback = authoredMarkProperty<number>(mark, 'pull');
    const resolution = resolveNumericChannel(context, binding, 'pull');
    if (resolution === undefined) return undefined;
    return {
      resolver: row => resolution.resolver(row) ?? fallback,
    };
  },
};
