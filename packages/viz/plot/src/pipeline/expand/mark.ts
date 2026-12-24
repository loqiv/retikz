import type { IRChild, IRScope } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';

import type { CoordinateFrame, InputMarkInstance, MarkChannels, MarkLoweringContext } from '../../contract';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlotMark } from '../../schemas';

const isScopeLayer = (layer: IRChild | null): layer is IRScope =>
  layer !== null && layer.type === 'scope' && 'children' in layer;

/** 将解析期确定的共享静态样式默认值写入外层 `IRScope.defaults.style` */
const applyResolvedScopeStyle = (layer: IRChild | null, channels: MarkChannels): IRChild | null => {
  if (!isScopeLayer(layer) || channels.scopeStyle === undefined) return layer;

  layer.defaults = {
    ...layer.defaults,
    style: mergeGraphicStyle(layer.defaults?.style, channels.scopeStyle),
  };
  return layer;
};

/** 执行已解析的 mark definition 将数据行下沉为图层 Scope 并应用共享静态样式默认值；无可绘制图元时返回 null */
export const lowerMark = (
  resolution: { definition: AnyMarkDefinition; operation: IRPlotMark },
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels = {},
  markContext?: MarkLoweringContext,
): IRChild | null =>
  applyResolvedScopeStyle(
    resolution.definition.lower(resolution.operation as never, instances, frame, channels, markContext),
    channels,
  );
