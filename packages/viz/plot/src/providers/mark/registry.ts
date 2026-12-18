import type { IRChild, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';

import type { CoordinateFrame, MarkChannels, InputMarkInstance, MarkLoweringContext } from '../../contract';
import type { IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import { intervalMarkDefinition, pathMarkDefinition, pointMarkDefinition } from './features';
import type { AnyMarkDefinition } from './types';

/** 内置图元 lowering 行为注册表，按图元类型查表分发；Plot mark schema 仍保持静态单一真源 */
export const MARK_REGISTRY: Record<PlotMark, AnyMarkDefinition> = {
  [PlotMark.Point]: pointMarkDefinition,
  [PlotMark.Path]: pathMarkDefinition,
  [PlotMark.Interval]: intervalMarkDefinition,
};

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
