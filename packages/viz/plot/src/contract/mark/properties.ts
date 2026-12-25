import type { IRGraphicStyle } from '@retikz/core';

import type { IRPlotChannel, IRPlotMark } from '../../schemas';
import { isPlotChannel } from '../channel';

/** 允许直接挂载在 `mark.encodings` 顶层的内置视觉通道字段名（排除 `order`/`series`/`position` 等结构字段） */
const DIRECT_MARK_VISUAL_CHANNELS: ReadonlySet<string> = new Set([
  'color',
  'fill',
  'stroke',
  'strokeWidth',
  'dashPattern',
  'zIndex',
  'dashed',
  'size',
  'shape',
  'rotate',
  'textColor',
]);

type MarkPropertiesOf<TMark extends IRPlotMark> = NonNullable<TMark['properties']>;

type MarkPropertyKey<TMark extends IRPlotMark> = TMark extends unknown ? keyof MarkPropertiesOf<TMark> & string : never;

type MarkPropertyValue<TMark extends IRPlotMark, TProperty extends PropertyKey> = TMark extends unknown
  ? TProperty extends keyof MarkPropertiesOf<TMark>
    ? MarkPropertiesOf<TMark>[TProperty]
    : never
  : never;

const readMarkChannelEncoding = (mark: IRPlotMark, channel: string): IRPlotChannel | undefined => {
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
      if (DIRECT_MARK_VISUAL_CHANNELS.has(channel)) {
        const direct = (encodings as Record<string, unknown> | undefined)?.[channel];
        return isPlotChannel(direct) ? direct : undefined;
      }
      return encodings?.channels?.[channel];
    }
  }
};

const readUnencodedOpacity = (mark: IRPlotMark): IRGraphicStyle['opacity'] | undefined => {
  const opacity = mark.properties?.opacity;
  if (opacity === undefined) return undefined;
  if (typeof opacity === 'number') {
    return readMarkChannelEncoding(mark, 'opacity') === undefined ? opacity : undefined;
  }
  const overall = readMarkChannelEncoding(mark, 'opacity') === undefined ? opacity.overall : undefined;
  const fill = readMarkChannelEncoding(mark, 'opacity.fill') === undefined ? opacity.fill : undefined;
  const stroke = readMarkChannelEncoding(mark, 'opacity.stroke') === undefined ? opacity.stroke : undefined;
  if (overall === undefined && fill === undefined && stroke === undefined) return undefined;
  return {
    ...(overall === undefined ? {} : { overall }),
    ...(fill === undefined ? {} : { fill }),
    ...(stroke === undefined ? {} : { stroke }),
  };
};

/** 读取图元指定视觉通道或自定义扩展通道的字段编码，其中透明度因子映射到 `opacity` 简写或其子成员；非内置视觉通道只从 `encodings.channels` 读取，避免被同名结构字段抢占 */
export const getMarkChannelEncoding = (mark: IRPlotMark, channel: string): IRPlotChannel | undefined =>
  readMarkChannelEncoding(mark, channel);

/** 读取未被同目标字段编码覆盖的固定属性值；`opacity` 按 `overall`/`fill`/`stroke` 独立因子剔除，未编码的标量简写保留原样 */
export const getUnencodedMarkProperty = <TMark extends IRPlotMark, TProperty extends MarkPropertyKey<TMark>>(
  mark: TMark,
  property: TProperty,
): MarkPropertyValue<TMark, TProperty> | undefined => {
  if (property === 'opacity') {
    return readUnencodedOpacity(mark) as MarkPropertyValue<TMark, TProperty> | undefined;
  }
  if (readMarkChannelEncoding(mark, property) !== undefined) return undefined;
  const properties = mark.properties as Record<string, unknown> | undefined;
  return properties?.[property] as MarkPropertyValue<TMark, TProperty> | undefined;
};
