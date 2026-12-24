import { NonBlankStringSchema } from '@retikz/foundation';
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

/** 图表命名主题定义 */
export const ChartThemeDefinitionSchema = strictObject({
  name: NonBlankStringSchema.describe('Registered Chart theme name'),
  base: NonBlankStringSchema.optional().describe('Optional registered base Chart theme name'),
  defaults: ChartDefaultsSchema.optional().describe('Sparse Chart Source defaults'),
  defaultPlot: PlotDefaultsSchema.optional().describe('Sparse Plot Source defaults forwarded to Plot'),
}).describe('Registered Chart theme Definition with Chart and Plot defaults');

/** Chart 外壳稀疏默认配置的 IR 类型 */
export type IRChartDefaults = ZodInfer<typeof ChartDefaultsSchema>;

/** 命名 Chart 主题定义的 IR 类型 */
export type IRChartThemeDefinition = ZodInfer<typeof ChartThemeDefinitionSchema>;
