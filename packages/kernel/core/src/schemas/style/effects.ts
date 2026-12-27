import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { number, strictObject, union, enum as zodEnum } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { CssColorSchema, OpacitySchema } from './primitives';

/** 阴影预设档位关键字（Tailwind 风格刻度） */
export const ShadowPreset = {
  /** 显式关闭阴影 */
  None: 'none',
  /** 极轻小阴影 */
  Sm: 'sm',
  /** 中等常规阴影 */
  Md: 'md',
  /** 较大层次阴影 */
  Lg: 'lg',
  /** 特大投影 */
  Xl: 'xl',
  /** 超大深度投影 */
  Xxl: '2xl',
} as const;

/** 阴影预设档位值联合 */
export type ShadowPreset = ValueOf<typeof ShadowPreset>;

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

const dropShadowCommonShape = {
  blur: NonNegativeNumberSchema.optional().describe('Blur radius in user units; zero gives a hard edge.'),
  color: CssColorSchema.optional().describe(
    'Shadow color, any CSS color (overrides preset); when neither preset nor color given = translucent black rgba(0,0,0,0.5).',
  ),
  opacity: OpacitySchema.optional().describe('Shadow opacity multiplier applied to the resolved shadow color.'),
};

/** 可用于预设对象分支的有效阴影档位（排除仅用于顶层简写的 `none`） */
const ActiveShadowPreset = {
  Sm: ShadowPreset.Sm,
  Md: ShadowPreset.Md,
  Lg: ShadowPreset.Lg,
  Xl: ShadowPreset.Xl,
  Xxl: ShadowPreset.Xxl,
} as const;

/** 基于预设档位的投影配置（可叠加显式字段覆盖） */
const PresetDropShadowSchema = strictObject({
  preset: zodEnum(ActiveShadowPreset).describe('Seeds offsets, blur and color.'),
  offsetX: number().optional().describe('Horizontal offset in user units.'),
  offsetY: number().optional().describe('Vertical offset in user units; positive is down.'),
  ...dropShadowCommonShape,
}).describe('Preset shadow with optional explicit field overrides.');

/** 显式双轴偏移的自定义投影配置 */
const CustomDropShadowSchema = strictObject({
  offsetX: number().describe('Horizontal offset in user units.'),
  offsetY: number().describe('Vertical offset in user units; positive is down.'),
  ...dropShadowCommonShape,
}).describe('Custom shadow defined by explicit offsetX and offsetY.');

/** 预设或自定义投影效果配置 */
export const DropShadowSchema = union([PresetDropShadowSchema, CustomDropShadowSchema]).describe(
  'Shadow configuration: either a `preset` (with optional overrides) or explicit `offsetX` + `offsetY`.',
);

/** IR shadow 对象分支（预设投影或显式双轴偏移投影） */
export type IRDropShadow = ZodInfer<typeof DropShadowSchema>;
