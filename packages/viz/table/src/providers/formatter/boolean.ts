import { strictObject, string } from 'zod';

import { defineCellFormatter } from '../../contract';
import { RetikzTableError } from '../../error';
import { BuiltinTableCellFormatter } from '../../schemas';

/** 将布尔值与空值映射为指定文案的内置单元格格式化器 */
export const BOOLEAN_CELL_FORMATTER = defineCellFormatter({
  name: BuiltinTableCellFormatter.Boolean,
  paramsSchema: strictObject({
    trueText: string().optional(),
    falseText: string().optional(),
    nullText: string().optional(),
  }),
  format: ({ value }, params) => {
    if (value === null) return params.nullText ?? null;
    if (typeof value !== 'boolean') throw new RetikzTableError('boolean formatter requires a boolean or null value');
    return value ? (params.trueText ?? 'true') : (params.falseText ?? 'false');
  },
});
