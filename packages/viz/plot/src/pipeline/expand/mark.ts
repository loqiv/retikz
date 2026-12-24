import type { IRChild, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';

import type { CoordinateFrame, InputMarkInstance, MarkChannels, MarkLoweringContext } from '../../contract';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlotMark } from '../../schemas';

const isScopeLayer = (layer: IRChild | null): layer is IRScope =>
  layer !== null && layer.type === 'scope' && 'children' in layer;

const applyScopeChannelDeliveries = (
  layer: IRChild | null,
  mark: IRPlotMark,
  rows: Array<DataRecord>,
  channels: MarkChannels,
): IRChild | null => {
  if (!isScopeLayer(layer)) return layer;

  for (const entry of channels.scopeDeliveries ?? []) {
    entry.deliver(layer, entry.value, { mark, rows });
  }

  return layer;
};

/** 执行已解析的 mark definition 将数据行下沉为图层 Scope 并应用 scope 通道交付；无可绘制图元时返回 null */
export const lowerMark = (
  resolution: { definition: AnyMarkDefinition; operation: IRPlotMark },
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels = {},
  markContext?: MarkLoweringContext,
): IRChild | null =>
  applyScopeChannelDeliveries(
    resolution.definition.lower(resolution.operation as never, instances, frame, channels, markContext),
    resolution.operation,
    instances.kind === 'rows' ? instances.rows : [],
    channels,
  );
