import { formatLocale as d3FormatLocale } from 'd3-format';
import { strictObject, string } from 'zod';

import { defineCellFormatter } from '../../contract';
import { RetikzTableError } from '../../error';
import { BuiltinTableCellFormatter } from '../../schemas';

const TABLE_NUMBER_LOCALE = d3FormatLocale({
  decimal: '.',
  thousands: ',',
  grouping: [3],
  currency: ['$', ''],
  percent: '%',
  minus: '−',
  nan: 'NaN',
});

const MAX_NUMBER_FORMAT_CACHE_SIZE = 256;

const NUMBER_FORMAT_CACHE = new Map<string, (value: number) => string>();

const numberFormatterFor = (specifier: string): ((value: number) => string) => {
  let formatter = NUMBER_FORMAT_CACHE.get(specifier);
  if (formatter === undefined) {
    formatter = TABLE_NUMBER_LOCALE.format(specifier);
    if (NUMBER_FORMAT_CACHE.size >= MAX_NUMBER_FORMAT_CACHE_SIZE) {
      const oldestKey = NUMBER_FORMAT_CACHE.keys().next().value;
      if (oldestKey !== undefined) NUMBER_FORMAT_CACHE.delete(oldestKey);
    }
    NUMBER_FORMAT_CACHE.set(specifier, formatter);
  }
  return formatter;
};

/** 使用固定区域设置的内置数值单元格格式化器 */
export const NUMBER_CELL_FORMATTER = defineCellFormatter({
  name: BuiltinTableCellFormatter.Number,
  optionsSchema: strictObject({
    specifier: string().optional(),
    nullText: string().optional(),
  }),
  format: ({ value }, options) => {
    if (value === null) return options.nullText ?? null;
    if (typeof value !== 'number') throw new RetikzTableError('number formatter requires a number or null value');
    return numberFormatterFor(options.specifier ?? '~g')(value);
  },
});
