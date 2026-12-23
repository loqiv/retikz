import { FieldMeasurementType } from '@retikz/data';

import type { AnyChannelDefinition, PositionChannelDefinition, PositionScalePolicy } from '../../../contract';
import { channelField, ChannelDefinitionKind, positionField } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlot, IRPlotPositionBinding } from '../../../schemas';

/** 内置位置通道对数学映射的消费策略 */
export const POSITION_SCALE_POLICIES: Readonly<Partial<Record<string, PositionScalePolicy>>> = {
  linear: { continuity: 'continuous', allowsBaseline: true },
  log: { continuity: 'continuous', allowsBaseline: false },
  pow: { continuity: 'continuous', allowsBaseline: false },
  sqrt: { continuity: 'continuous', allowsBaseline: false },
  symlog: { continuity: 'continuous', allowsBaseline: false },
  radial: { continuity: 'continuous', allowsBaseline: true, padding: 'radial' },
  time: { continuity: 'continuous', allowsBaseline: true, tickKind: FieldMeasurementType.Temporal },
  band: { continuity: 'discrete', allowsBaseline: true },
  point: { continuity: 'discrete', allowsBaseline: true },
};

const markEncoding = (mark: unknown): Record<string, IRPlotPositionBinding | undefined> | undefined =>
  (mark as { encodings?: { position?: Record<string, IRPlotPositionBinding | undefined> } }).encodings?.position;

const buildPositionChannelDefinition = (role: string): PositionChannelDefinition => ({
  channel: role,
  kind: ChannelDefinitionKind.Position,
  role,
  scales: POSITION_SCALE_POLICIES,
  pick: mark => positionField(markEncoding(mark)?.[role]),
});

/** 为坐标系位置角色构造通道定义索引并合并自定义覆盖；多个自定义通道绑定同一角色时抛出错误 */
export const createPositionChannelDefinitions = (
  roles: ReadonlyArray<string>,
  custom: ReadonlyArray<AnyChannelDefinition> = [],
): ReadonlyMap<string, PositionChannelDefinition> => {
  const out = new Map<string, PositionChannelDefinition>();
  for (const role of roles) out.set(role, buildPositionChannelDefinition(role));
  const customRoles = new Set<string>();
  for (const definition of custom) {
    if (definition.kind !== 'position' || !out.has(definition.role)) continue;
    if (customRoles.has(definition.role))
      throw new RetikzPlotError(`multiple position channels consume role "${definition.role}"`);
    customRoles.add(definition.role);
    out.set(definition.role, definition);
  }
  return out;
};

export const bindPositionFields = (source: IRPlot, channels?: ReadonlyArray<AnyChannelDefinition>): IRPlot => {
  if (!channels?.some(channel => channel.kind === 'position')) return source;
  const roles = channels.flatMap(channel => (channel.kind === 'position' ? [channel.role] : []));
  const definitions = createPositionChannelDefinitions(roles, channels);
  const marks = source.marks.map(mark => {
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
