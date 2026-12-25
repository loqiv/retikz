import type { PlotFieldCollector } from '../../../contract';
import type { IRPlotPathMark } from '../../../schemas';
import { PathMarkSchema } from '../../../schemas';
import { collectCommonEncodingFields } from '../_shared';
import type { MarkDefinition } from '../types';

/** 收集 path mark 独有字段：连接顺序、series 拆分与逐行堆叠闭合基线字段 */
const collectPathMarkChannelFields = (mark: IRPlotPathMark, fields: PlotFieldCollector): void => {
  fields.addFields(mark.encodings.order, mark.encodings.series, mark.encodings.closure?.baseline);
};

/** 内置 path mark 纯领域 definition（Core IR 下沉归 `pipeline/mark`） */
export const pathMarkDefinition: MarkDefinition<IRPlotPathMark> = {
  schema: PathMarkSchema,
  host: 'path',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectCommonEncodingFields(mark, fields);
    collectPathMarkChannelFields(mark, fields);
  },
};
