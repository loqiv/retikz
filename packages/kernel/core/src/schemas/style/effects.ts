import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { enum as zodEnum, number, strictObject, union } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import { SHADOW_TOKEN_KEYS, SHADOW_TOKEN_REFS, formatInvalidTokenMessage } from '../../shared';
import type { ShadowTokenRef } from '../../shared';
import { CssColorSchema, OpacitySchema } from './primitives';

/** W3C 分离式混合模式集合（16 种，SVG 与 Canvas 共有交集） */
export const BlendMode = {
  /** 标准混合，等价于省略，用于显式覆盖外层设置 */
  Normal: 'normal',
  /** 正片叠底 */
  Multiply: 'multiply',
  /** 滤色 */
  Screen: 'screen',
  /** 叠加 */
  Overlay: 'overlay',
  /** 变暗 */
  Darken: 'darken',
  /** 变亮 */
  Lighten: 'lighten',
  /** 颜色减淡 */
  ColorDodge: 'color-dodge',
  /** 颜色加深 */
  ColorBurn: 'color-burn',
  /** 强光 */
  HardLight: 'hard-light',
  /** 柔光 */
  SoftLight: 'soft-light',
  /** 差值 */
  Difference: 'difference',
  /** 排除 */
  Exclusion: 'exclusion',
  /** 色相 */
  Hue: 'hue',
  /** 饱和度 */
  Saturation: 'saturation',
  /** 颜色 */
  Color: 'color',
  /** 明度 */
  Luminosity: 'luminosity',
} as const;

/** 混合模式值联合 */
export type BlendMode = ValueOf<typeof BlendMode>;

const SHADOW_VALUE_KEYWORDS = ['none', ...SHADOW_TOKEN_REFS] as const;
const SHADOW_TIER_SET: ReadonlySet<string> = new Set(SHADOW_TOKEN_KEYS);
const SHADOW_VALUE_FALLBACK_MESSAGE = `Expected 'none', a shadow token (${SHADOW_TOKEN_REFS.join(', ')}), or a drop shadow object.`;

const dropShadowCommonShape = {
  blur: NonNegativeNumberSchema.optional().describe('Blur radius in user units; zero gives a hard edge.'),
  color: CssColorSchema.optional().describe(
    'Shadow color (CSS color or $color.* / $palette.* token); defaults to translucent black rgba(0,0,0,0.5).',
  ),
  opacity: OpacitySchema.optional().describe('Shadow opacity multiplier applied to the resolved shadow color.'),
};

const ShadowKeywordSchema = zodEnum(SHADOW_VALUE_KEYWORDS, {
  error: issue => {
    if (typeof issue.input !== 'string') return SHADOW_VALUE_FALLBACK_MESSAGE;
    const trimmed = issue.input.trim();
    if (SHADOW_TIER_SET.has(trimmed)) {
      return `Invalid shadow value '${issue.input}'. Did you mean '$shadow.${trimmed}'? Available shadow tokens: ${SHADOW_TOKEN_REFS.join(', ')}.`;
    }
    if (trimmed.startsWith('$')) {
      return formatInvalidTokenMessage('shadow', issue.input, SHADOW_TOKEN_REFS);
    }
    return SHADOW_VALUE_FALLBACK_MESSAGE;
  },
}).describe('Disable shadow ("none") or reference a theme shadow token ($shadow.sm..2xl).');

/** 显式双轴偏移的自定义投影配置（也用于主题 `tokens.shadow` 定义） */
export const DropShadowSchema = strictObject({
  offsetX: number().describe('Horizontal offset in user units.'),
  offsetY: number().describe('Vertical offset in user units; positive is down.'),
  ...dropShadowCommonShape,
}).describe('Custom shadow defined by explicit offsetX and offsetY.');

/** 图形投影取值：关闭、主题投影档位引用或显式双轴偏移投影配置 */
export const ShadowValueSchema: ZodType<IRShadowValue, IRShadowValue> = union([
  ShadowKeywordSchema,
  DropShadowSchema,
]).describe(
  'Drop shadow on the primary geometry: "none", theme shadow token ($shadow.sm..2xl), or explicit shadow object.',
);

/** 显式双轴偏移投影 IR 类型（也用于主题 `tokens.shadow` 定义） */
export type IRDropShadow = ZodInfer<typeof DropShadowSchema>;

/** IR shadow 完整取值（`'none'`、`$shadow.*` 或 `IRDropShadow`） */
export type IRShadowValue = 'none' | ShadowTokenRef | IRDropShadow;
