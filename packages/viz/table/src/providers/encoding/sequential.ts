import { CssColorSchema } from '@retikz/core';
import { resolveScale } from '@retikz/data';
import type { NumericRange } from '@retikz/math';
import { number, strictObject, tuple } from 'zod';

import { defineCellVisualScale } from '../../contract';
import { RetikzTableError } from '../../error';
import { BuiltinTableCellVisualScale } from '../../schemas';

const domainSchema = tuple([number(), number()]).refine(([start, end]) => start <= end, {
  message: 'sequential-color domain start must be less than or equal to end',
});

const rangeSchema = tuple([CssColorSchema, CssColorSchema]);

/** 将连续数值线性插值为颜色的内置视觉比例尺 */
export const SEQUENTIAL_COLOR_CELL_VISUAL_SCALE = defineCellVisualScale({
  name: BuiltinTableCellVisualScale.SequentialColor,
  optionsSchema: strictObject({
    domain: domainSchema.optional(),
    range: rangeSchema.optional(),
  }),
  resolve: (options, values, context) => {
    if (options.domain === undefined && values.length === 0) return undefined;
    // Data 自动推域会跳过非有限值；表格须让这些值进入显式域校验。
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const value of values) {
      if (typeof value !== 'number') throw new RetikzTableError('sequential-color selected values must be numbers');
      if (options.domain === undefined) {
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
      }
    }
    const domain: NumericRange = options.domain ?? [minimum, maximum];
    const selectedRange = options.range ?? context.sequentialColors;
    if (selectedRange === undefined) {
      throw new RetikzTableError('sequential-color requires a range or sequential Table defaults');
    }

    const range: [string, string] = [selectedRange[0], selectedRange[1]];
    const mapping = resolveScale(
      { kind: 'linear', domain: [domain[0], domain[1]], range, params: { interpolation: 'color', clamp: true } },
      { values },
    );

    return {
      of: value => {
        if (typeof value !== 'number') throw new RetikzTableError('sequential-color values must be numbers');
        const mapped = mapping.map(value);
        return typeof mapped === 'string' ? mapped : undefined;
      },
      legendForm: 'ramp',
      domain,
      range,
    };
  },
});
