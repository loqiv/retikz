import type { IRChild, IRScope } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';

import type { CoordinateFrame, InputMarkInstance, MarkChannels } from '../../contract';
import type { IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import { lowerIntervalLayer, lowerLinkInstances, lowerPathMark, lowerPointLayer } from './features';
import type { MarkLoweringContext } from './types';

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

const lowerMarkOperation = (
  operation: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  markContext?: MarkLoweringContext,
): IRChild | null => {
  switch (operation.type) {
    case PlotMark.Point:
      return lowerPointLayer(operation, instances, frame, channels, markContext);
    case PlotMark.Path:
      return lowerPathMark(operation, instances, frame, channels, markContext);
    case PlotMark.Interval:
      return lowerIntervalLayer(operation, instances, frame, channels, markContext);
    case PlotMark.Link:
      return lowerLinkInstances(operation, instances, frame, channels, markContext);
  }
};

/** 将封闭内置图元操作与数据实例下沉为 Core IR 图层 Scope 并应用共享静态样式默认值；无可绘制图元时返回 `null` */
export const lowerMark = (
  operation: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels = {},
  markContext?: MarkLoweringContext,
): IRChild | null =>
  applyResolvedScopeStyle(lowerMarkOperation(operation, instances, frame, channels, markContext), channels);
