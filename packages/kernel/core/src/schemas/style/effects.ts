import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { strictObject, enum as zodEnum, number } from 'zod';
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

/** 校验预设阴影或显式偏移；单独指定的样式字段覆盖预设值 */
export const DropShadowSchema = strictObject({
  preset: zodEnum(ShadowPreset).optional().describe('Seeds offsets, blur and color.'),
  offsetX: number().optional().describe('Horizontal offset in user units.'),
  offsetY: number().optional().describe('Vertical offset in user units; positive is down.'),
  blur: NonNegativeNumberSchema.optional().describe('Blur radius in user units; zero gives a hard edge.'),
  color: CssColorSchema.optional().describe(
    'Shadow color, any CSS color (overrides preset); when neither preset nor color given = translucent black rgba(0,0,0,0.5).',
  ),
  opacity: OpacitySchema.optional().describe('Shadow opacity multiplier applied to the resolved shadow color.'),
})
  .refine(s => s.preset !== undefined || (s.offsetX !== undefined && s.offsetY !== undefined), {
    message: 'Provide a `preset`, or explicit `offsetX` + `offsetY`.',
  })
  .describe('Explicit fields override the shadow preset.');

/** IR shadow 对象分支（可带 preset 与显式字段覆盖） */
export type IRDropShadow = ZodInfer<typeof DropShadowSchema>;
