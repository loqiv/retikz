import { NonBlankStringSchema, NonNegativeNumberSchema, PositiveNumberSchema } from '@retikz/foundation';
import { array, literal, preprocess, record, strictObject, union, enum as zodEnum } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ThemeMode } from '../../shared';
import { DropShadowSchema } from '../style/effects';
import { CssColorSchema } from '../style/primitives';
import {
  CUSTOM_TOKEN_KEY_PATTERN,
  CustomTokenKeySchema,
  PlainCssColorSchema,
  PlainFontFamilySchema,
} from '../style/tokens';
import { ClassNameSchema, rejectPrototypeKey } from './class';
import { StyleDefaultsSchema } from './defaults';

const NonEmptyStaticPaletteSchema = array(PlainCssColorSchema).min(1);
const MultiStopStaticPaletteSchema = array(PlainCssColorSchema).min(2);

/** 前景色（墨色）：由强到弱 4 级对比度阶梯 */
export const ThemeForegroundColorsSchema = strictObject({
  primary: CssColorSchema.optional().describe('L1 strongest foreground: body text, titles, primary paths, axis lines.'),
  secondary: CssColorSchema.optional().describe('L2 secondary foreground: captions, tick labels, secondary paths.'),
  muted: CssColorSchema.optional().describe('L3 muted foreground: node borders, card outlines, table grid borders.'),
  subtle: CssColorSchema.optional().describe('L4 subtle foreground: grid lines, reference guides.'),
}).describe('Foreground ink hierarchy from strongest to most subtle.');

/** 背景色：由底到局部 3 级空间纵深 */
export const ThemeBackgroundColorsSchema = strictObject({
  base: CssColorSchema.optional().describe('Base scene backdrop color (also used as contextual-color blend backdrop).'),
  surface: CssColorSchema.optional().describe('Elevated surface color for nodes, panels, cards, and plot areas.'),
  subtle: CssColorSchema.optional().describe('Subtle recessed surface for groups, table headers, and zebra rows.'),
}).describe('Background surface elevation hierarchy.');

/** 主次强调色：1 个主题色 + 2 个辅助色 */
export const ThemeEmphasisColorsSchema = strictObject({
  primary: CssColorSchema.optional().describe('Primary theme emphasis color.'),
  secondary: CssColorSchema.optional().describe('Secondary companion emphasis color.'),
  accent: CssColorSchema.optional().describe('High-attention accent color for callouts and highlights.'),
}).describe('Primary, secondary, and accent emphasis colors.');

/** 状态语义色 */
export const ThemeStatusColorsSchema = strictObject({
  success: CssColorSchema.optional().describe('Success / positive status color.'),
  warning: CssColorSchema.optional().describe('Warning / caution status color.'),
  error: CssColorSchema.optional().describe('Error / critical status color.'),
}).describe('Semantic status colors.');

/** 语义颜色域：4 个闭合内置分类子组 + 独立自定义色字典 */
export const ThemeColorTokensSchema = strictObject({
  foreground: ThemeForegroundColorsSchema.optional(),
  background: ThemeBackgroundColorsSchema.optional(),
  emphasis: ThemeEmphasisColorsSchema.optional(),
  status: ThemeStatusColorsSchema.optional(),
  custom: record(CustomTokenKeySchema, CssColorSchema)
    .optional()
    .describe('Custom semantic colors referenced via "$color.custom.<name>".'),
}).describe('Semantic color tokens grouped by visual role.');

/** 具名色板域：领域无关的有序静态颜色数组集合 */
export const ThemePaletteTokensSchema = strictObject({
  categorical: NonEmptyStaticPaletteSchema.optional().describe('Non-empty categorical color palette.'),
  sequential: MultiStopStaticPaletteSchema.optional().describe('Sequential color ramp with at least 2 colors.'),
  diverging: MultiStopStaticPaletteSchema.optional().describe('Diverging color ramp with at least 2 colors.'),
})
  .catchall(NonEmptyStaticPaletteSchema)
  .superRefine((palette, context) => {
    for (const key of Object.keys(palette)) {
      if (key === 'categorical' || key === 'sequential' || key === 'diverging') continue;
      if (!CUSTOM_TOKEN_KEY_PATTERN.test(key)) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `Invalid custom palette key '${key}': must be non-empty and cannot contain whitespace, ".", or "$".`,
        });
      }
    }
  })
  .describe(
    'Domain-agnostic color palettes referenced via "$palette.<name>.<index>". Custom palette keys must be non-empty without whitespace, ".", or "$".',
  );

/** 字体与基准排版标量域 */
export const ThemeFontTokensSchema = strictObject({
  sans: PlainFontFamilySchema.optional().describe('Sans-serif font family stack.'),
  serif: PlainFontFamilySchema.optional().describe('Serif font family stack.'),
  mono: PlainFontFamilySchema.optional().describe('Monospace font family stack.'),
  size: PositiveNumberSchema.optional().describe('Base font size seed in user units (> 0).'),
  lineHeight: PositiveNumberSchema.optional().describe('Default line-height multiplier (> 0).'),
}).describe('Typography font stacks and base size/line-height seeds.');

/** 单档投影定义（仅允许显式偏移投影或 "none"） */
export const ThemeShadowTierValueSchema = union([DropShadowSchema, literal('none')]);

/** 投影档位域 */
export const ThemeShadowTokensSchema = strictObject({
  sm: ThemeShadowTierValueSchema.optional(),
  md: ThemeShadowTierValueSchema.optional(),
  lg: ThemeShadowTierValueSchema.optional(),
  xl: ThemeShadowTierValueSchema.optional(),
  '2xl': ThemeShadowTierValueSchema.optional(),
}).describe('Theme shadow tiers referenced via "$shadow.sm..2xl".');

/** 闭合的 7 大抽象视觉 Token 域（tokens 与 dark 共用此稀疏契约） */
export const ThemeTokensSchema = strictObject({
  color: ThemeColorTokensSchema.optional(),
  palette: ThemePaletteTokensSchema.optional(),
  font: ThemeFontTokensSchema.optional(),
  spacing: PositiveNumberSchema.optional().describe(
    'Base spacing seed in user units (> 0); derives $spacing.xs..xl tiers.',
  ),
  radius: NonNegativeNumberSchema.optional().describe(
    'Base corner radius seed in user units (>= 0); derives $radius.none..full tiers.',
  ),
  stroke: PositiveNumberSchema.optional().describe(
    'Base stroke width seed in user units (> 0); derives $stroke.thin|normal|thick tiers.',
  ),
  shadow: ThemeShadowTokensSchema.optional(),
}).describe('Closed 7-domain abstract visual tokens.');

const ClassesRecordSchema = record(ClassNameSchema, StyleDefaultsSchema);

/** 具名稀疏样式，按元素声明顺序叠加 */
export const ThemeClassesSchema = preprocess(rejectPrototypeKey<IRThemeClasses>, ClassesRecordSchema).describe(
  'Named style defaults shared by nodes, paths, scopes and composites.',
);

/** 全局场景主题配置（挂在 `IRScene.theme`） */
export const ThemeSchema = strictObject({
  name: NonBlankStringSchema.optional().describe('Registered external theme name; omitted uses the built-in baseline.'),
  mode: zodEnum(ThemeMode).optional().describe('Color mode ("light" or "dark"). Defaults to "light".'),
  tokens: ThemeTokensSchema.optional().describe('Inline default (light) abstract visual token overrides.'),
  dark: ThemeTokensSchema.optional().describe(
    'Inline dark-mode abstract visual token overrides; validated in all modes and layered when mode is "dark".',
  ),
  classes: ThemeClassesSchema.optional(),
  defaults: StyleDefaultsSchema.optional().describe(
    'Scene-root default styles (Core channels plus opt-in namespace:type composite channels, forbids reset); preserved across Scope.defaults.reset.',
  ),
}).describe(
  'Global scene theme configuration: external name/mode selection with optional inline tokens, dark, defaults, and classes overrides.',
);

export type IRThemeForegroundColors = ZodInfer<typeof ThemeForegroundColorsSchema>;
export type IRThemeBackgroundColors = ZodInfer<typeof ThemeBackgroundColorsSchema>;
export type IRThemeEmphasisColors = ZodInfer<typeof ThemeEmphasisColorsSchema>;
export type IRThemeStatusColors = ZodInfer<typeof ThemeStatusColorsSchema>;
export type IRThemeColorTokens = ZodInfer<typeof ThemeColorTokensSchema>;
export type IRThemePaletteTokens = ZodInfer<typeof ThemePaletteTokensSchema>;
export type IRThemeFontTokens = ZodInfer<typeof ThemeFontTokensSchema>;
export type IRThemeShadowTokens = ZodInfer<typeof ThemeShadowTokensSchema>;
export type IRThemeTokens = ZodInfer<typeof ThemeTokensSchema>;
export type IRThemeClasses = ZodInfer<typeof ClassesRecordSchema>;
export type IRTheme = ZodInfer<typeof ThemeSchema>;
