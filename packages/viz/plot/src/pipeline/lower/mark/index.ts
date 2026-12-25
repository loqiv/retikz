import type { IRChild, IRScope } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';

import type { CoordinateFrame, InputMarkInstance, MarkChannels, MarkPositionResolution } from '../../../contract';
import type { IRPlotMark } from '../../../schemas';
import type { CompiledMark } from '../../compile';
import { compileMark } from '../../compile';
import type { CoreMarkLoweringContext } from '../types';
import { lowerCompiledIntervalMark } from './interval';
import { lowerCompiledLinkMark } from './link';
import { lowerCompiledPathMark } from './path';
import { lowerCompiledPointMark } from './point';

export { buildCellGeometryNode } from './cell-node';
export type { ChannelDeliveryEntry, MarkChannelDeliveries, MarkDeliveryInput } from './delivery';
export { bindMarkChannelDeliveries } from './delivery';
export { compiledPathCurveToSteps } from './path';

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
): IRChild | null => applyResolvedScopeStyle(lowerCompiledMarkOperation(compiled, channels, markContext), channels);

/** 兼容单元测试直调的单图元编译加下沉便捷入口 */
export const lowerMark = (
  operation: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels = {},
  markContext?: CoreMarkLoweringContext & {
    positions?: MarkPositionResolution;
    rowIndexOffset?: number;
  },
): IRChild | null => {
  const compiled = compileMark(operation, instances, frame, channels, {
    markIndex: markContext?.markIndex ?? 0,
    ...(markContext?.plotId === undefined ? {} : { plotId: markContext.plotId }),
    ...(markContext?.provenance === undefined ? {} : { provenance: markContext.provenance }),
    ...(markContext?.positions === undefined ? {} : { positions: markContext.positions }),
    ...(markContext?.diagnostics === undefined ? {} : { diagnostics: markContext.diagnostics }),
    ...(markContext?.rowIndexOffset === undefined ? {} : { rowIndexOffset: markContext.rowIndexOffset }),
    ...(markContext?.coordinateProjection === undefined
      ? {}
      : { coordinateProjection: markContext.coordinateProjection }),
  });
  return compiled === null ? null : lowerCompiledMark(compiled, channels, markContext);
};
