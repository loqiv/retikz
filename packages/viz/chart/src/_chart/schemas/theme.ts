import { LayoutContainerBoxSchema, LayoutGapSchema } from '@retikz/layout';
import { PlotDefaultsSchema } from '@retikz/plot';
import { SurfaceBackgroundSchema } from '@retikz/standard/presentation';
import type { infer as ZodInfer } from 'zod';
import { strictObject } from 'zod';

import { ChartPresentationDefaultsSchema } from './presentation';

/** 图表外层内边距配置 */
export const ChartPaddingSchema = LayoutContainerBoxSchema.shape.padding.unwrap();

/** 图表外层布局默认配置 */
export const ChartDefaultsLayoutSchema = strictObject({
  padding: ChartPaddingSchema.optional().describe('Chart content padding default'),
  gap: LayoutGapSchema.optional().describe('Chart presentation slot gap default'),
}).describe('Sparse Chart layout defaults without external dimensions');

/** 图表外壳默认配置 */
export const ChartDefaultsSchema = strictObject({
  background: SurfaceBackgroundSchema.optional().describe('Default Chart surface background'),
  layout: ChartDefaultsLayoutSchema.optional().describe('Optional Chart layout defaults'),
  presentation: ChartPresentationDefaultsSchema.optional().describe('Optional Chart presentation defaults'),
}).describe('Sparse Chart defaults using formal Chart Source fields');

/** 图表主题解析器返回的稀疏默认配置片段校验 schema */
export const ChartThemeSourceSchema = strictObject({
  defaults: ChartDefaultsSchema.optional().describe('Sparse Chart Source defaults'),
  defaultPlot: PlotDefaultsSchema.optional().describe('Sparse Plot Source defaults forwarded to Plot'),
}).describe('Sparse Chart and Plot defaults returned by a Chart theme resolver');

/** Chart 外壳稀疏默认配置的 IR 类型 */
export type IRChartDefaults = ZodInfer<typeof ChartDefaultsSchema>;
