import { getPathStepSlots } from '@retikz/core';

import type { PlotFieldCollector } from '../../../contract';
import type { IRPlotLinkMark, IRPlotMarkTarget } from '../../../schemas';
import { collectCommonEncodingFields } from '../_shared';
import type { MarkDefinition } from '../types';

/** 遍历连接图元声明中所有图元锚点引用（`from`/`to` 或 `steps` 槽位） */
export const forEachLinkMarkTarget = (
  mark: IRPlotLinkMark,
  visit: (role: string, target: IRPlotMarkTarget) => void,
): void => {
  if ('steps' in mark.encodings) {
    for (let index = 0; index < mark.encodings.steps.length; index += 1) {
      for (const { slot, value } of getPathStepSlots(mark.encodings.steps[index])) {
        if ('mark' in value) visit(`steps.${index}.${slot}`, value);
      }
    }
    return;
  }
  if ('mark' in mark.encodings.from) visit('from', mark.encodings.from);
  if ('mark' in mark.encodings.to) visit('to', mark.encodings.to);
};

/** 收集连接图元专属的目标键与流带宽度字段 */
const collectLinkSpecificFields = (mark: IRPlotLinkMark, fields: PlotFieldCollector): void => {
  forEachLinkMarkTarget(mark, (_role, target) => {
    if ('field' in target.key) fields.addField(target.key.field);
  });
  fields.addChannel(mark.encodings.ribbon?.width);
  fields.addChannel(mark.encodings.ribbon?.endWidth);
};

/** 内置 link mark 纯领域 definition（Core IR 下沉归 `pipeline/mark`） */
export const linkMarkDefinition: MarkDefinition<IRPlotLinkMark> = {
  host: 'path',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectLinkSpecificFields(mark, fields);
    collectCommonEncodingFields(mark, fields);
  },
};
