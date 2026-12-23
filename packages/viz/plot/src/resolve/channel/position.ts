import type { AnyChannelDefinition } from '../../contract';
import { channelField } from '../../contract';
import { createPositionChannelDefinitions } from '../../providers';
import type { IRPlot, IRPlotPositionBinding } from '../../schemas';
import { PlotMark } from '../../schemas';

/** 将自定义位置通道声明的字段绑定规范化到 mark.encodings.position */
export const bindPositionFields = (source: IRPlot, channels?: ReadonlyArray<AnyChannelDefinition>): IRPlot => {
  if (!channels?.some(channel => channel.kind === 'position')) return source;
  const roles = channels.flatMap(channel => (channel.kind === 'position' ? [channel.role] : []));
  const definitions = createPositionChannelDefinitions(roles, channels);
  const marks = source.marks.map(mark => {
    if (mark.type === PlotMark.Link) return mark;
    const position = mark.encodings?.position as Record<string, IRPlotPositionBinding | undefined> | undefined;
    const bindings: Record<string, IRPlotPositionBinding | undefined> = position ? { ...position } : {};
    let changed = false;
    for (const [role, definition] of definitions) {
      const current = position?.[role];
      if (current !== undefined && !('field' in current)) continue;
      const picked = definition.pick(mark);
      if (picked !== undefined) {
        bindings[role] = { field: channelField(picked) };
        changed = true;
      }
    }
    if (!changed) return mark;
    return Object.assign({}, mark, { encodings: { ...mark.encodings, position: bindings } });
  });
  return { ...source, marks };
};
