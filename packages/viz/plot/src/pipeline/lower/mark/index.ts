import type { IRChild, IRGraphicStyle, IRScope } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';

import type { MarkChannels } from '../../../contract';
import type { CompiledMark } from '../../compile';
import type { CoreMarkLoweringContext } from '../types';
import { lowerCompiledIntervalMark } from './interval';
import { lowerCompiledLinkMark } from './link';
import { lowerCompiledPathMark } from './path';
import { lowerCompiledPointMark } from './point';

export type { ChannelDeliveryEntry, MarkChannelDeliveries, MarkDeliveryInput } from './delivery';
export { bindMarkChannelDeliveries } from './delivery';
export { compiledPathCurveToSteps } from './path';
export { buildCellGeometryNode } from './shared';

const isScopeLayer = (layer: IRChild | null): layer is IRScope =>
  layer !== null && layer.type === 'scope' && 'children' in layer;

/** 将解析期确定的共享静态样式默认值写入外层 `IRScope.defaults.style` */
const applyResolvedScopeStyle = (layer: IRChild | null, scopeStyle: IRGraphicStyle | undefined): IRChild | null => {
  if (!isScopeLayer(layer) || scopeStyle === undefined) return layer;

  layer.defaults = {
    ...layer.defaults,
    style: mergeGraphicStyle(layer.defaults?.style, scopeStyle),
  };
  return layer;
};

const lowerCompiledMarkOperation = (
  compiled: CompiledMark,
  channels: MarkChannels,
  markContext?: CoreMarkLoweringContext,
): IRChild | null => {
  switch (compiled.kind) {
    case 'point':
      return lowerCompiledPointMark(compiled, channels, markContext);
    case 'path':
      return lowerCompiledPathMark(compiled, channels, markContext);
    case 'interval':
      return lowerCompiledIntervalMark(compiled, channels, markContext);
    case 'link':
      return lowerCompiledLinkMark(compiled, channels, markContext);
  }
};

/** 将已编译的纯领域图元产物下沉为 Core IR 图层 Scope 并应用共享静态样式默认值；无可绘制图元时返回 `null` */
export const lowerCompiledMark = (
  compiled: CompiledMark,
  channels: MarkChannels = {},
  markContext?: CoreMarkLoweringContext,
): IRChild | null =>
  applyResolvedScopeStyle(lowerCompiledMarkOperation(compiled, channels, markContext), channels.scopeStyle);
