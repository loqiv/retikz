import type { IRGraphicStyle } from '@retikz/core';

import { RetikzPlotError } from '../../error';
import type { IRPlotChannel, IRPlotMark, IRPlotPathClosure, IRPlotPathMark } from '../../schemas';
import { isPlotChannel } from '../channel';

/** 解析后的路径闭合策略：静态闭合（`cycle` / `baseline`）或数据驱动的逐行堆叠基线 */
export type CanonicalPathClosure = IRPlotPathClosure | { kind: 'stack'; baselineField: string };

/** 读取图元指定视觉通道或自定义扩展通道的字段编码，其中透明度因子映射到 `opacity` 简写或其子成员 */
export const getMarkChannelEncoding = (mark: IRPlotMark, channel: string): IRPlotChannel | undefined => {
  const encodings = mark.encodings;
  const opacity = encodings?.opacity;
  switch (channel) {
    case 'opacity':
      return opacity === undefined ? undefined : isPlotChannel(opacity) ? opacity : opacity.overall;
    case 'opacity.fill':
      return opacity === undefined || isPlotChannel(opacity) ? undefined : opacity.fill;
    case 'opacity.stroke':
      return opacity === undefined || isPlotChannel(opacity) ? undefined : opacity.stroke;
    default: {
      const direct = (encodings as Record<string, unknown> | undefined)?.[channel];
      if (isPlotChannel(direct)) return direct;
      return encodings?.channels?.[channel];
    }
  }
};

/** 读取未被同目标字段编码覆盖的固定属性值；`opacity` 按 `overall`/`fill`/`stroke` 独立因子剔除，未编码的标量简写保留原样 */
export const getUnencodedMarkProperty = <T>(mark: IRPlotMark, property: string): T | undefined => {
  if (property === 'opacity') {
    const opacity = mark.properties?.opacity;
    if (opacity === undefined) return undefined;
    if (typeof opacity === 'number') {
      return (getMarkChannelEncoding(mark, 'opacity') === undefined ? opacity : undefined) as T | undefined;
    }
    const overall = getMarkChannelEncoding(mark, 'opacity') === undefined ? opacity.overall : undefined;
    const fill = getMarkChannelEncoding(mark, 'opacity.fill') === undefined ? opacity.fill : undefined;
    const stroke = getMarkChannelEncoding(mark, 'opacity.stroke') === undefined ? opacity.stroke : undefined;
    if (overall === undefined && fill === undefined && stroke === undefined) return undefined;
    return {
      ...(overall === undefined ? {} : { overall }),
      ...(fill === undefined ? {} : { fill }),
      ...(stroke === undefined ? {} : { stroke }),
    } as T;
  }
  if (getMarkChannelEncoding(mark, property) !== undefined) return undefined;
  return (mark.properties as Record<string, unknown> | undefined)?.[property] as T | undefined;
};

/** 返回剔除了已被字段编码（含 `encodings.channels`）覆盖的固定外观属性副本；透明度按 `overall`/`fill`/`stroke` 独立因子剔除 */
export const getUnencodedMarkProperties = <T extends IRPlotMark>(mark: T): T['properties'] => {
  if (mark.properties === undefined) return undefined;
  const properties: Record<string, unknown> = { ...mark.properties };
  const encodings = mark.encodings;
  for (const [channel, binding] of Object.entries(encodings ?? {})) {
    if (channel === 'label' || channel === 'opacity' || channel === 'channels') continue;
    if (isPlotChannel(binding)) delete properties[channel];
  }
  for (const [channel, binding] of Object.entries(encodings?.channels ?? {})) {
    if (isPlotChannel(binding)) delete properties[channel];
  }
  if (properties.opacity !== undefined) {
    const opacity = getUnencodedMarkProperty<IRGraphicStyle['opacity']>(mark, 'opacity');
    if (opacity === undefined) delete properties.opacity;
    else properties.opacity = opacity;
  }
  return properties;
};

/** 解析路径图元的闭合策略，并在静态与编码闭合冲突时抛出错误 */
export const resolvePathClosure = (mark: IRPlotPathMark): CanonicalPathClosure | undefined => {
  const staticClosure = mark.properties?.closure;
  const baselineField = mark.encodings.closure?.baseline;
  if (staticClosure !== undefined && baselineField !== undefined) {
    throw new RetikzPlotError('plot: static properties.closure cannot be combined with encodings.closure.baseline');
  }
  if (baselineField !== undefined) return { kind: 'stack', baselineField };
  return staticClosure;
};
