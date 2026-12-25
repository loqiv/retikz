import { getPathStepSlots } from '@retikz/core';

import type { PlotFieldCollector } from '../../../contract';
import type { IRPlotLinkMark } from '../../../schemas';
import { LinkMarkSchema } from '../../../schemas';
import { collectCommonEncodingFields } from '../_shared';
import type { MarkDefinition } from '../types';

/** 收集连接图元专属的目标键与流带宽度字段 */
const collectLinkSpecificFields = (mark: IRPlotLinkMark, fields: PlotFieldCollector): void => {
  if ('steps' in mark.encodings) {
    for (const step of mark.encodings.steps) {
      for (const { value } of getPathStepSlots(step)) {
        if ('mark' in value && 'field' in value.key) fields.addField(value.key.field);
      }
    }
  } else {
    for (const endpoint of [mark.encodings.from, mark.encodings.to]) {
      if ('mark' in endpoint && 'field' in endpoint.key) fields.addField(endpoint.key.field);
    }
  }
  fields.addChannel(mark.encodings.ribbon?.width);
  fields.addChannel(mark.encodings.ribbon?.endWidth);
};

/** 内置 link mark 纯领域 definition（Core IR 下沉归 `pipeline/mark`） */
export const linkMarkDefinition: MarkDefinition<IRPlotLinkMark> = {
  schema: LinkMarkSchema,
  host: 'path',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectLinkSpecificFields(mark, fields);
    collectCommonEncodingFields(mark, fields);
  },
};
