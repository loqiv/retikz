import type { IRNodeLabel } from '@retikz/core';
import { readFieldPath } from '@retikz/data';

import type { MarkChannelDefinition, LabelResolver } from '../../../contract';
import { ChannelDefinitionKind, labelEntries } from '../../../contract';
import type { IRPlotLabelEncoding, IRPlotMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import { formatFieldLabelValue, labelOf, reportChannelRowFailure } from '../_shared';

/** 内置文本通道 definition 的按名称索引类型 */
type BuiltinTextChannels = {
  /** 把数据值解析为 mark 标签内容的通道 */
  label: MarkChannelDefinition<IRNodeLabel['text']>;
};

/** 创建内置文本通道时可注入的运行时 label resolver */
export type BuiltinTextChannelOptions = {
  /** 按 mark id 索引的运行时标签回调 */
  resolveLabel?: Record<string, LabelResolver>;
};

/** 文本目标的字段来源、固定内容与显示配置 */
type LabelContentSources = {
  isPointText: boolean;
  field?: string;
  text?: IRNodeLabel['text'];
  displayFormat?: string;
};

const labelContentSources = (mark: IRPlotMark): LabelContentSources => {
  if (mark.type === PlotMark.Point && (mark.encodings.text !== undefined || mark.properties?.text !== undefined)) {
    return {
      isPointText: true,
      field: mark.encodings.text,
      text: mark.properties?.text,
      displayFormat: mark.properties?.displayFormat,
    };
  }
  const label = labelEntries(mark.properties?.label).at(0);
  const encoding = labelEntries<IRPlotLabelEncoding>(mark.encodings?.label).at(0);
  return {
    isPointText: false,
    field: encoding?.text,
    text: label?.text,
    displayFormat:
      label !== undefined && 'displayFormat' in label && typeof label.displayFormat === 'string'
        ? label.displayFormat
        : undefined,
  };
};

/** 创建内置文本通道定义集合，支持按图元标识注入运行时标签回调 */
export const createBuiltinTextChannels = (options: BuiltinTextChannelOptions = {}): BuiltinTextChannels => ({
  label: {
    channel: 'label',
    kind: ChannelDefinitionKind.Mark,
    resolve: (ctx, mark) => {
      const { isPointText, field, text, displayFormat } = labelContentSources(mark);
      const id = mark.id;
      const runtime = id !== undefined ? options.resolveLabel?.[id] : undefined;
      if (field === undefined && text === undefined && runtime === undefined) return undefined;

      const fieldType = field === undefined ? undefined : ctx.model.find(definition => definition.name === field)?.type;
      const diagnostics = ctx.diagnostics;
      return {
        resolver: row => {
          if (runtime !== undefined) {
            return labelOf(text, row, { fieldType, resolveLabel: runtime, field, displayFormat });
          }
          if (field !== undefined) {
            const raw = readFieldPath(row, field);
            if (raw === null || raw === undefined) {
              if (diagnostics !== undefined) {
                reportChannelRowFailure(diagnostics, {
                  channel: isPointText ? 'text' : 'label.text',
                  ...(isPointText ? {} : { labelIndex: 0 }),
                  field,
                  row,
                  raw,
                });
              }
              return text;
            }
            return formatFieldLabelValue(raw, displayFormat, fieldType);
          }
          return text;
        },
      };
    },
  },
});
