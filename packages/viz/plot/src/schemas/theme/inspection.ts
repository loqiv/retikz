import { ThemeMode } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import { array, enum as zodEnum, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ColorSchemeNameSchema } from '../scale';
import { PlotColorPaletteSchema, PlotDefaultsSchema, PlotShapePaletteSchema } from './schema';
import { PlotAxisRuleSchema } from './token-rule';

/** Plot 主题默认来源在解析检查结果中的稳定分类 */
export const PlotThemeLayerKind = {
  /** Plot 内置中性默认基线层 */
  Neutral: 'neutral',
  /** 通过主题定义注册的命名主题样式层 */
  Style: 'style',
  /** 写在当前 Plot IR `defaultPlot` / `plotRules` 上的源码覆盖层 */
  Source: 'source',
} as const;

/** Plot 主题默认值来源分类取值 */
export type PlotThemeLayerKind = ValueOf<typeof PlotThemeLayerKind>;

/** 单个 Plot 主题默认值来源记录 */
export const PlotDefaultsSourceRecordSchema = strictObject({
  kind: zodEnum(PlotThemeLayerKind).describe('Kind of Plot defaults source'),
  path: NonBlankStringSchema.describe('Stable path for this Plot defaults source'),
  defaults: PlotDefaultsSchema.optional().describe('Sparse defaults contributed by this source'),
}).describe('One Plot defaults source preserved in effective cascade order');

/** 单条 Plot 坐标轴规则来源记录 */
export const PlotAxisRuleSourceRecordSchema = strictObject({
  kind: zodEnum(PlotThemeLayerKind).describe('Kind of Plot rule source'),
  sourcePath: NonBlankStringSchema.describe('Stable path of the Plot defaults source that owns this rule'),
  path: NonBlankStringSchema.describe('Stable path for this ordered Plot Axis rule'),
  rule: PlotAxisRuleSchema.describe('Axis rule preserved in effective cascade order'),
}).describe('One Axis rule and its actual Plot source');

/** 主题解析后的完整 Plot 调色板，提供离散色板、连续/发散色阶方案与分类形状序列 */
export const PlotPaletteResolutionSchema = strictObject({
  categorical: PlotColorPaletteSchema.describe(
    'Resolved discrete color palette for ordinal color scales; unencoded marks use its first entry',
  ),
  sequential: ColorSchemeNameSchema.describe('Resolved default color scheme name for sequential scales'),
  diverging: ColorSchemeNameSchema.describe('Resolved default color scheme name for diverging scales'),
  shape: PlotShapePaletteSchema.describe('Resolved default shape sequence for categorical shape channels'),
}).describe('Complete Plot palette after the theme defaults cascade');

/** 经主题级联解析后的最终 Plot 默认配置（保证 `palette` 完整） */
const PlotResolvedDefaultsSchema = strictObject({
  ...PlotDefaultsSchema.shape,
  palette: PlotPaletteResolutionSchema.describe('Complete resolved Plot palette'),
}).describe('Resolved Plot defaults with a complete palette before dimension-specific Axis rules');

/** Plot 主题级联解析结果 */
export const PlotThemeResolutionSchema = strictObject({
  name: NonBlankStringSchema.optional().describe('Optional Core Theme selecting a Plot definition'),
  mode: zodEnum(ThemeMode).describe('Effective Core Theme mode selecting the Neutral Plot defaults'),
  defaults: PlotResolvedDefaultsSchema.describe(
    'Resolved Plot defaults (including complete palette) before dimension-specific Axis rules',
  ),
  layers: array(PlotDefaultsSourceRecordSchema).min(1).describe('Plot defaults sources in their actual cascade order'),
  rules: array(PlotAxisRuleSourceRecordSchema).describe(
    'Axis rules in their actual cascade order with stable source paths',
  ),
})
  .superRefine((resolution, context) => {
    if (resolution.layers.length === 0) return;
    const neutral = resolution.layers[0];
    if (neutral.kind !== PlotThemeLayerKind.Neutral || neutral.path !== '$default/' + resolution.mode) {
      context.addIssue({
        code: 'custom',
        path: ['layers', 0],
        message: 'Plot defaults cascade must begin with the effective Neutral source',
      });
    }

    const sourcePaths = new Set(resolution.layers.map(layer => layer.path));
    resolution.rules.forEach((source, index) => {
      if (!sourcePaths.has(source.sourcePath) || !source.path.startsWith(source.sourcePath + '/plotRules/')) {
        context.addIssue({
          code: 'custom',
          path: ['rules', index],
          message: 'Plot Axis rule source must identify an effective defaults layer and ordered rule path',
        });
      }
    });
  })
  .describe('Stable JSON-safe Plot defaults resolution and inspection result');

/** 解析检查结果中保留的单个 Plot 默认值来源记录 */
export type IRPlotDefaultsSourceRecord = ZodInfer<typeof PlotDefaultsSourceRecordSchema>;

/** 解析检查结果中保留的单个 Plot 坐标轴规则来源记录 */
export type IRPlotAxisRuleSourceRecord = ZodInfer<typeof PlotAxisRuleSourceRecordSchema>;

/** 经主题级联解析后的完整 Plot 调色板 */
export type IRPlotPaletteResolution = ZodInfer<typeof PlotPaletteResolutionSchema>;

/** Plot 主题级联解析结果 */
export type IRPlotThemeResolution = ZodInfer<typeof PlotThemeResolutionSchema>;
