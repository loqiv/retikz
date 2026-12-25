import type { IRPaintValue } from '@retikz/core';

import type { ChannelValueResolver, MarkChannels, PlotFieldCollector } from '../../../contract';
import {
  collectLabelEncodingBindings,
  collectMarkPositionInputs,
  expandLabelEntries,
  getMarkChannelEncoding,
  isPlotChannel,
} from '../../../contract';
import type { IRPlotAnchorId, IRPlotLabelEncoding, IRPlotMark, IRPlotPositionBinding } from '../../../schemas';
import { PlotMark } from '../../../schemas';

type KnownChannelValueMap = {
  color: string;
  fill: IRPaintValue;
  stroke: IRPaintValue;
  size: number;
  strokeWidth: number;
  'ribbon.width': number;
  'ribbon.endWidth': number;
};

/** 图元标签字段编码来源类型 */
export type MarkLabelFieldSource =
  | string
  | IRPlotLabelEncoding
  | ReadonlyArray<string | IRPlotLabelEncoding>
  | undefined;

/** 按内置已知通道名或扩展通道名读取逐行视觉值解析器；未解析该通道时返回 `undefined` */
export function getChannelValueResolver<TKey extends keyof KnownChannelValueMap>(
  channels: MarkChannels,
  channel: TKey,
): ChannelValueResolver<KnownChannelValueMap[TKey]> | undefined;
export function getChannelValueResolver(channels: MarkChannels, channel: string): ChannelValueResolver | undefined;
export function getChannelValueResolver(channels: MarkChannels, channel: string): ChannelValueResolver | undefined {
  return channels.values?.[channel];
}

/** 收集图元全部位置角色输入引用的数据字段 */
export const collectPositionRoleFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  for (const position of collectMarkPositionInputs(mark)) {
    for (const input of Object.values<IRPlotPositionBinding | undefined>(position)) {
      if (input !== undefined && 'field' in input) fields.addField(input.field);
    }
  }
};

/** 收集图元编码中直接声明的内置视觉通道与自定义 `channels` 扩展通道字段 */
export const collectEncodingChannelFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  const encodings = mark.encodings;
  if (encodings === undefined) return;
  for (const target of ['color', 'fill', 'stroke', 'strokeWidth', 'dashPattern', 'zIndex'] as const) {
    fields.addChannel(encodings[target]);
  }
  for (const target of ['opacity', 'opacity.fill', 'opacity.stroke'] as const) {
    fields.addChannel(getMarkChannelEncoding(mark, target));
  }
  if ('dashed' in encodings) fields.addChannel(encodings.dashed);
  if (mark.type === PlotMark.Point) {
    fields.addChannel(mark.encodings.textColor);
    fields.addChannel(mark.encodings.size);
    fields.addChannel(mark.encodings.shape);
    fields.addChannel(mark.encodings.rotate);
  }
  for (const binding of Object.values(encodings.channels ?? {})) {
    if (isPlotChannel(binding)) fields.addChannel(binding);
  }
};

/** 收集标签内容及已声明叶子样式编码引用的数据字段 */
export const collectMarkLabelFields = (label: MarkLabelFieldSource, fields: PlotFieldCollector): void => {
  for (const entry of expandLabelEntries(label)) {
    fields.addField(entry.text);
    for (const [, binding] of collectLabelEncodingBindings(entry)) fields.addChannel(binding);
  }
};

/** 收集图元附属数据项标签引用的数据字段 */
export const collectDatumLabelFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  collectMarkLabelFields(mark.encodings?.label, fields);
};

/** 收集锚点 `field` 与 `template` 中 `{field:...}` 占位符引用的源字段 */
export const collectAnchorIdFields = (anchorId: IRPlotAnchorId | undefined, fields: PlotFieldCollector): void => {
  if (anchorId === undefined) return;
  if ('field' in anchorId) {
    fields.addField(anchorId.field);
    return;
  }
  if (!('template' in anchorId)) return;

  for (const match of anchorId.template.matchAll(/\{field:([^}]+)\}/g)) fields.addField(match[1]);
};

/** 收集位置类图元共用的位置、通道、标签与锚点字段依赖 */
export const collectCommonEncodingFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  collectPositionRoleFields(mark, fields);
  collectEncodingChannelFields(mark, fields);
  collectDatumLabelFields(mark, fields);
  collectAnchorIdFields(mark.anchorId, fields);
};
