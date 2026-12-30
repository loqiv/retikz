import { CssColorSchema } from '@retikz/core';
import { resolveScale } from '@retikz/data';
import { array, number, strictObject } from 'zod';

import { defineCellVisualScale } from '../../contract';
import { RetikzTableError } from '../../error';
import { BuiltinTableCellVisualScale } from '../../schemas';

const thresholdsSchema = array(number()).superRefine((thresholds, context) => {
  thresholds.forEach((threshold, index) => {
    if (index > 0 && threshold <= thresholds[index - 1]) {
      context.addIssue({ code: 'custom', path: [index], message: 'thresholds must be strictly increasing' });
    }
  });
});

const rangeSchema = array(CssColorSchema).min(1);

/** 按递增数值阈值分档映射颜色的内置视觉比例尺 */
export const THRESHOLD_COLOR_CELL_VISUAL_SCALE = defineCellVisualScale({
  name: BuiltinTableCellVisualScale.ThresholdColor,
  paramsSchema: strictObject({
    thresholds: thresholdsSchema,
    range: rangeSchema.optional(),
  }),
  resolve: (params, values, context) => {
    values.forEach(value => {
      if (typeof value !== 'number') throw new RetikzTableError('threshold-color selected values must be numbers');
    });
    const defaults = context.categoricalColors;
    if (params.range === undefined && defaults === undefined) {
      throw new RetikzTableError('threshold-color requires a range or categorical Table defaults');
    }

    const range = [...(params.range ?? defaults?.slice(0, params.thresholds.length + 1) ?? [])];
    if (range.length !== params.thresholds.length + 1) {
      throw new RetikzTableError(`threshold-color range must contain ${params.thresholds.length + 1} colors`);
    }

    const domain = [...params.thresholds];
    const mapping = resolveScale({ kind: 'threshold', range, params: { breakpoints: domain } }, { values });

    return {
      of: value => {
        if (typeof value !== 'number') throw new RetikzTableError('threshold-color values must be numbers');
        const mapped = mapping.map(value);
        return typeof mapped === 'string' ? mapped : undefined;
      },
      legendForm: 'swatch',
      domain,
      range,
      edges: [...(mapping.thresholds ?? [])],
    };
  },
});
