import type { ValueOf } from '@retikz/foundation';
import { PositiveNumberSchema } from '@retikz/foundation';
import { string, union, enum as zodEnum, number, strictObject } from 'zod';
import type { infer as ZodInfer, ZodType } from 'zod';

import type { FontFamilyValue } from '../../shared';
import { FontFamilyTokenRefSchema, PlainFontFamilySchema } from '../style/tokens';

/** CSS font-weight 关键字 */
export const FontWeightKeyword = {
  /** 常规字重 */
  Normal: 'normal',
  /** 加粗字重 */
  Bold: 'bold',
} as const;

/** CSS font-weight 关键字取值 */
export type FontWeightKeyword = ValueOf<typeof FontWeightKeyword>;

/** CSS font-style 关键字 */
export const FontStyle = {
  /** 常规字体样式 */
  Normal: 'normal',
  /** 斜体样式 */
  Italic: 'italic',
  /** 倾斜样式 */
  Oblique: 'oblique',
} as const;

/** CSS font-style 关键字取值 */
export type FontStyle = ValueOf<typeof FontStyle>;

/** Web 风格字号 preset */
export const WebFontSizePreset = {
  Xxs: '2xs',
  Xs: 'xs',
  Sm: 'sm',
  Base: 'base',
  Lg: 'lg',
  Xl: 'xl',
  Xl2: '2xl',
  Xl3: '3xl',
  Xl4: '4xl',
  Xl5: '5xl',
  Xl6: '6xl',
  Xl7: '7xl',
  Xl8: '8xl',
  Xl9: '9xl',
} as const;

/** 字号 preset 取值 */
export type WebFontSizePreset = ValueOf<typeof WebFontSizePreset>;

/** Web 风格字号 preset 到 root font size 的比例 */
export const webFontSizeRatio = {
  [WebFontSizePreset.Xxs]: 0.625,
  [WebFontSizePreset.Xs]: 0.75,
  [WebFontSizePreset.Sm]: 0.875,
  [WebFontSizePreset.Base]: 1,
  [WebFontSizePreset.Lg]: 1.125,
  [WebFontSizePreset.Xl]: 1.25,
  [WebFontSizePreset.Xl2]: 1.5,
  [WebFontSizePreset.Xl3]: 1.875,
  [WebFontSizePreset.Xl4]: 2.25,
  [WebFontSizePreset.Xl5]: 3,
  [WebFontSizePreset.Xl6]: 3.75,
  [WebFontSizePreset.Xl7]: 4.5,
  [WebFontSizePreset.Xl8]: 6,
  [WebFontSizePreset.Xl9]: 8,
} as const satisfies Record<ValueOf<typeof WebFontSizePreset>, number>;

/** em 或 rem 相对字号 */
const RelativeFontSizeSchema = string()
  .regex(/^(?:\d+(?:\.\d+)?|\.\d+)(?:em|rem)$/)
  .refine(value => Number.parseFloat(value) > 0)
  .describe('Relative font size with `em` or `rem`, resolved during compile.') as ZodType<
  RelativeFontSize,
  RelativeFontSize
>;

/** 数值、预设或相对字号 */
export const FontSizeSchema = union([
  PositiveNumberSchema,
  zodEnum(WebFontSizePreset),
  RelativeFontSizeSchema,
]).describe('Font size as user units, web preset, or relative `em` / `rem` value.');

/** CSS 字体族字符串或主题字体族 Token 引用（普通字面量分支置首以减少热路径分配） */
export const FontFamilySchema: ZodType<FontFamilyValue, FontFamilyValue> = union([
  PlainFontFamilySchema,
  FontFamilyTokenRefSchema,
]).describe('CSS font family or $font.* token.');

/** 字重关键字或数值字重 */
export const FontWeightSchema = union([zodEnum(FontWeightKeyword), number()]);

/** CSS 字体样式关键字 */
export const FontStyleSchema = zodEnum(FontStyle);

/** 字体样式配置 */
export const FontSchema = strictObject({
  family: FontFamilySchema.optional().describe('CSS font family or $font.* token.'),
  size: FontSizeSchema.optional().describe(
    'Font size in user units, web presets (scaled from theme.tokens.font.size), or relative units. Omitted fields use inherited text defaults.',
  ),
  weight: FontWeightSchema.optional(),
  style: FontStyleSchema.optional(),
});

/** 相对 em / rem 字号 */
type RelativeFontSize = `${number}em` | `${number}rem`;

/** 字体规格 IR 类型（所有字段可选，编译期解析默认值） */
export type IRFont = ZodInfer<typeof FontSchema>;
