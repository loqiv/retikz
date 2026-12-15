import type { ChartMarkDefinition } from '../../_chart/contract';
import { defineChartMark } from '../../_chart/contract';
import { markSlotsOf, resolvePointMark } from '../_shared';
import { PointChartType } from '../constants';
import { ScatterChartMarkSchema } from './schema';

/** Scatter Chart 的 authored mark Definition */
export const scatterMarkDefinition: ChartMarkDefinition = defineChartMark({
  kind: PointChartType.Scatter,
  schema: ScatterChartMarkSchema,
  resolve: context => {
    const slots = markSlotsOf(context);
    return {
      marks: [resolvePointMark(slots.encodings, slots.properties)],
    };
  },
});
