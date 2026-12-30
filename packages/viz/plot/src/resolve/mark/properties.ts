import type { IRGraphicStyle } from '@retikz/core';

import type { IRPlotChannel, IRPlotMark } from '../../schemas';
import { LinkMarkKind, PlotMark } from '../../schemas';

/** 允许直接挂载在 `mark.encodings` 顶层的内置视觉通道字段名（按确定顺序，排除 `order`/`series`/`position` 等结构字段） */
const DIRECT_MARK_VISUAL_CHANNEL_ORDER = [
  'color',
  'fill',
  'stroke',
  'strokeWidth',
  'zIndex',
  'dashPattern',
  'rotate',
  'textColor',
  'dashed',
  'size',
  'shape',
] as const;

const DIRECT_MARK_VISUAL_CHANNELS: ReadonlySet<string> = new Set(DIRECT_MARK_VISUAL_CHANNEL_ORDER);

type MarkPropertiesOf<TMark extends IRPlotMark> = NonNullable<TMark['properties']>;

type MarkPropertyKey<TMark extends IRPlotMark> = TMark extends unknown ? keyof MarkPropertiesOf<TMark> & string : never;

type MarkPropertyValue<TMark extends IRPlotMark, TProperty extends PropertyKey> = TMark extends unknown
  ? TProperty extends keyof MarkPropertiesOf<TMark>
    ? MarkPropertiesOf<TMark>[TProperty]
    : never
  : never;

/** 判断未知值是否符合 `IRPlotChannel` 通道绑定形态（裸字段字符串或 `{ field, scale }`） */
export const isPlotChannel = (value: unknown): value is IRPlotChannel =>
  typeof value === 'string' ||
  (typeof value === 'object' &&
    value !== null &&
    'field' in value &&
    typeof value.field === 'string' &&
    'scale' in value &&
    typeof value.scale === 'string');

/** 读取图元指定视觉通道或自定义扩展通道的字段编码，其中透明度因子映射到 `opacity` 简写或其子成员；非内置视觉通道只从 `encodings.channels` 读取，避免被同名结构字段抢占 */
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
      if (DIRECT_MARK_VISUAL_CHANNELS.has(channel)) {
        const direct = (encodings as Record<string, unknown> | undefined)?.[channel];
        return isPlotChannel(direct) ? direct : undefined;
      }
      return encodings?.channels?.[channel];
    }
  }
};

/** 收集图元实际声明的全部图元级视觉通道绑定（按稳定顺序输出，含流带专属通道与自定义 `encodings.channels`） */
export const collectMarkEncodingBindings = (mark: IRPlotMark): Array<[string, IRPlotChannel]> => {
  const bindings: Array<[string, IRPlotChannel]> = [];
  const encodings = mark.encodings as Record<string, unknown> | undefined;

  for (const channel of ['color', 'fill', 'stroke'] as const) {
    const binding = encodings?.[channel];
    if (isPlotChannel(binding)) bindings.push([channel, binding]);
  }

  for (const channel of ['opacity', 'opacity.fill', 'opacity.stroke'] as const) {
    const binding = getMarkChannelEncoding(mark, channel);
    if (binding !== undefined) bindings.push([channel, binding]);
  }

  for (const channel of DIRECT_MARK_VISUAL_CHANNEL_ORDER) {
    if (channel === 'color' || channel === 'fill' || channel === 'stroke') continue;
    const binding = encodings?.[channel];
    if (isPlotChannel(binding)) bindings.push([channel, binding]);
  }

  if (mark.type === PlotMark.Link && mark.properties?.kind === LinkMarkKind.Ribbon) {
    const width = mark.encodings.ribbon?.width;
    if (width !== undefined) bindings.push(['ribbon.width', width]);
    const endWidth = mark.encodings.ribbon?.endWidth;
    if (endWidth !== undefined) bindings.push(['ribbon.endWidth', endWidth]);
  }

  if (mark.encodings?.channels !== undefined) {
    for (const [channel, binding] of Object.entries(mark.encodings.channels)) {
      if (isPlotChannel(binding)) bindings.push([channel, binding]);
    }
  }

  return bindings;
};

/** 读取未被同目标字段编码覆盖的固定属性值；`opacity` 按 `overall`/`fill`/`stroke` 独立因子剔除，未编码的标量简写保留原样 */
export const getUnencodedMarkProperty = <TMark extends IRPlotMark, TProperty extends MarkPropertyKey<TMark>>(
  mark: TMark,
  property: TProperty,
): MarkPropertyValue<TMark, TProperty> | undefined => {
  if (property === 'opacity') {
    const opacity = mark.properties?.opacity;
    if (opacity === undefined) return undefined;
    if (typeof opacity === 'number') {
      return (getMarkChannelEncoding(mark, 'opacity') === undefined ? opacity : undefined) as
        | MarkPropertyValue<TMark, TProperty>
        | undefined;
    }
    const overall = getMarkChannelEncoding(mark, 'opacity') === undefined ? opacity.overall : undefined;
    const fill = getMarkChannelEncoding(mark, 'opacity.fill') === undefined ? opacity.fill : undefined;
    const stroke = getMarkChannelEncoding(mark, 'opacity.stroke') === undefined ? opacity.stroke : undefined;
    if (overall === undefined && fill === undefined && stroke === undefined) return undefined;
    const unencoded: IRGraphicStyle['opacity'] = {
      ...(overall === undefined ? {} : { overall }),
      ...(fill === undefined ? {} : { fill }),
      ...(stroke === undefined ? {} : { stroke }),
    };
    return unencoded as MarkPropertyValue<TMark, TProperty> | undefined;
  }
  if (getMarkChannelEncoding(mark, property) !== undefined) return undefined;
  const properties = mark.properties as Record<string, unknown> | undefined;
  return properties?.[property] as MarkPropertyValue<TMark, TProperty> | undefined;
};
