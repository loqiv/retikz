import { PlotSchema } from '@retikz/plot';
import type { infer as ZodInfer, ZodObject, ZodOptional } from 'zod';
import { strictObject } from 'zod';

const plotCoordinateShape = PlotSchema.options[0].shape;
const plotViewShape = PlotSchema.options[1].shape;

/** 图表级 Plot 扩展配置 */
export const ChartPlotExtensionSchema: ZodObject<{
  transform: typeof plotCoordinateShape.transform;
  scales: ZodOptional<typeof plotCoordinateShape.scales>;
  defaultPlot: typeof plotCoordinateShape.defaultPlot;
  plotRules: typeof plotCoordinateShape.plotRules;
  padding: typeof plotCoordinateShape.padding;
  axisGap: typeof plotCoordinateShape.axisGap;
  view: ZodOptional<typeof plotViewShape.view>;
  marks: ZodOptional<typeof plotCoordinateShape.marks>;
  guides: typeof plotCoordinateShape.guides;
}> = strictObject({
  transform: plotCoordinateShape.transform,
  scales: plotCoordinateShape.scales.optional(),
  defaultPlot: plotCoordinateShape.defaultPlot,
  plotRules: plotCoordinateShape.plotRules,
  padding: plotCoordinateShape.padding,
  axisGap: plotCoordinateShape.axisGap,
  view: plotViewShape.view.optional(),
  marks: plotCoordinateShape.marks.optional(),
  guides: plotCoordinateShape.guides,
}).describe('Optional explicit Plot refinement; recipe-generated Plot state is never stored here');

/** Chart 中 Plot 扩展配置片段的 IR 类型 */
export type IRChartPlotExtension = ZodInfer<typeof ChartPlotExtensionSchema>;
