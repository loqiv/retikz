import { getPathStepSlots } from '@retikz/core';

import { getChannelField } from '../../contract';
import { getIntervalExtentBound } from '../../providers';
import type {
  IRPlotAnchorId,
  IRPlotChannel,
  IRPlotIntervalMark,
  IRPlotLabelEncoding,
  IRPlotMark,
  IRPlotPositionBinding,
} from '../../schemas';
import { PlotMark } from '../../schemas';
import { DimensionRole } from '../../shared';
import { collectLabelEncodingBindings, expandLabelEntries } from './label';
import { forEachLinkMarkTarget } from './link';
import { getMarkChannelEncoding, isPlotChannel } from './properties';

const INTERVAL_ROLES = [DimensionRole.X, DimensionRole.Y] as const;

/** 字段收集器：把 mark 声明中引用外部数据源的字段加入集合 */
export type PlotFieldCollector = {
  /** 加入一个字段名；undefined 表示该位置没有字段引用 */
  addField: (field?: string) => void;
  /** 批量加入多个字段名；其中的 `undefined` 会被自动忽略 */
  addFields: (...fields: Array<string | undefined>) => void;
  /** 加入编码引用的字段路径，固定属性不经过字段收集器 */
  addChannel: (channel?: IRPlotChannel) => void;
};

/** 图元标签字段编码来源类型 */
export type MarkLabelFieldSource =
  | string
  | IRPlotLabelEncoding
  | ReadonlyArray<string | IRPlotLabelEncoding>
  | undefined;

/** 创建共享传入 `Set` 的 plot 字段收集器，收集时直接原地写入集合并忽略常量绑定 */
export const createFieldCollector = (fields: Set<string>): PlotFieldCollector => ({
  addField: field => {
    if (field !== undefined) fields.add(field);
  },
  addFields: (...sourceFields) => {
    for (const field of sourceFields) {
      if (field !== undefined) fields.add(field);
    }
  },
  addChannel: channel => {
    if (channel === undefined) return;
    fields.add(getChannelField(channel));
  },
});

/** 按图元几何结构枚举实际消费的全部非空位置输入记录 */
export const collectMarkPositionInputs = (
  mark: IRPlotMark,
): Array<Partial<Record<DimensionRole, IRPlotPositionBinding>>> => {
  switch (mark.type) {
    case PlotMark.Link: {
      const positions: Array<Partial<Record<DimensionRole, IRPlotPositionBinding>>> = [];
      if ('steps' in mark.encodings) {
        for (const step of mark.encodings.steps) {
          for (const { value } of getPathStepSlots(step)) {
            if ('x' in value) positions.push(value);
          }
        }
        return positions;
      }
      for (const endpoint of [mark.encodings.from, mark.encodings.to]) {
        if (!('mark' in endpoint)) positions.push(endpoint);
      }
      return positions;
    }
    case PlotMark.Interval: {
      const positions: Array<Partial<Record<DimensionRole, IRPlotPositionBinding>>> = [];
      if (mark.encodings?.position !== undefined) {
        const position: Partial<Record<DimensionRole, IRPlotPositionBinding>> = {};
        let hasPosition = false;
        for (const role of INTERVAL_ROLES) {
          const input = mark.encodings.position[role];
          // 被显式 [from, to] 接管的轴上，position[role] 仅作为居中刻度标签，不参与该轴位置域与类型推导
          if (input === undefined || getIntervalExtentBound(mark, role) !== undefined) continue;
          position[role] = input;
          hasPosition = true;
        }
        if (hasPosition) positions.push(position);
      }

      if (mark.encodings?.bounds !== undefined) {
        for (const endpoint of ['from', 'to'] as const) {
          const endpointPosition: Partial<Record<DimensionRole, IRPlotPositionBinding>> = {};
          let hasEndpoint = false;
          for (const role of INTERVAL_ROLES) {
            const extent = getIntervalExtentBound(mark, role);
            if (extent === undefined) continue;
            endpointPosition[role] = extent[endpoint];
            hasEndpoint = true;
          }
          if (hasEndpoint) positions.push(endpointPosition);
        }
      }
      return positions;
    }
    case PlotMark.Path:
      return mark.encodings.baseline === undefined
        ? [mark.encodings.position]
        : [mark.encodings.position, mark.encodings.baseline];
    default:
      return mark.encodings.position === undefined ? [] : [mark.encodings.position];
  }
};

const collectPositionRoleFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  for (const position of collectMarkPositionInputs(mark)) {
    for (const input of Object.values<IRPlotPositionBinding | undefined>(position)) {
      if (input !== undefined && 'field' in input) fields.addField(input.field);
    }
  }
};

const collectEncodingChannelFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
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

const collectMarkLabelFields = (label: MarkLabelFieldSource, fields: PlotFieldCollector): void => {
  for (const entry of expandLabelEntries(label)) {
    fields.addField(entry.text);
    for (const [, binding] of collectLabelEncodingBindings(entry)) fields.addChannel(binding);
  }
};

const collectAnchorIdFields = (anchorId: IRPlotAnchorId | undefined, fields: PlotFieldCollector): void => {
  if (anchorId === undefined) return;
  if ('field' in anchorId) {
    fields.addField(anchorId.field);
    return;
  }
  if (!('template' in anchorId)) return;

  for (const match of anchorId.template.matchAll(/\{field:([^}]+)\}/g)) fields.addField(match[1]);
};

const collectIntervalSpecificFields = (mark: IRPlotIntervalMark, fields: PlotFieldCollector): void => {
  fields.addField(mark.encodings?.series);
  const bounds = mark.encodings?.bounds;
  if (bounds === undefined) return;
  for (const role of INTERVAL_ROLES) {
    const bound = bounds[role];
    if (bound === undefined) continue;
    if ('group' in bound) {
      fields.addField(bound.group);
    } else {
      const position = mark.encodings?.position?.[role];
      if (position !== undefined && 'field' in position) fields.addField(position.field);
    }
  }
};

/** 完整收集封闭 4 类内置图元引用的全部源字段（含位置、通道、标签、锚点及图元专属字段） */
export const collectMarkFields = (mark: IRPlotMark, fields: PlotFieldCollector): void => {
  collectPositionRoleFields(mark, fields);
  collectEncodingChannelFields(mark, fields);
  collectMarkLabelFields(mark.encodings?.label, fields);
  collectAnchorIdFields(mark.anchorId, fields);
  switch (mark.type) {
    case PlotMark.Point:
      fields.addChannel(mark.encodings.text);
      return;
    case PlotMark.Path:
      fields.addFields(mark.encodings.order, mark.encodings.series);
      return;
    case PlotMark.Link:
      forEachLinkMarkTarget(mark, (_role, target) => {
        if ('field' in target.key) fields.addField(target.key.field);
      });
      fields.addChannel(mark.encodings.ribbon?.width);
      fields.addChannel(mark.encodings.ribbon?.endWidth);
      return;
    case PlotMark.Interval:
      collectIntervalSpecificFields(mark, fields);
      return;
  }
};
