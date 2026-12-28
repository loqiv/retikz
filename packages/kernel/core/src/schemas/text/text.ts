import type { ValueOf } from '@retikz/foundation';
import { PositiveIntegerSchema, PositiveNumberSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, strictObject, string, boolean, array, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ContextualColorSchema } from '../style/graphic';
import { OpacitySchema } from '../style/primitives';
import { FontSchema, FontSizeSchema } from './font';

/** Node 文字颜色的宿主专用关键字 */
const NODE_TEXT_COLOR_CONTRAST = 'contrast' as const;

/** 节点与多行文本共享的文字对齐关键字 */
export const NodeTextAlign = {
  Start: 'start',
  Middle: 'middle',
  End: 'end',
} as const;

export type NodeTextAlign = ValueOf<typeof NodeTextAlign>;

/** 多行文本横向对齐方式 */
export const TextAlignSchema = zodEnum(NodeTextAlign).describe('Text alignment within a multi-line text block.');

/** 文本行高数值 */
export const LineHeightSchema = PositiveNumberSchema.describe('Text line height in user units.');

/** 混排行纯文本片段配置 */
export const TextSegmentSchema = strictObject({
  text: string(),
  fill: ContextualColorSchema.optional().describe(
    'Per-segment text color: CSS color, $color.*/$palette.* token, or weight derived from effective host text color.',
  ),
  opacity: OpacitySchema.optional(),
  font: FontSchema.optional().describe(
    'Per-segment font overrides; missing fields inherit from the line / block font.',
  ),
});

/** 混排行行内公式片段配置 */
export const MathSegmentSchema = strictObject({
  fontSize: FontSizeSchema.optional().describe('Math font size; omitted values inherit the effective line font size.'),
  tex: string().describe('LaTeX source for this segment.'),
  displayMode: boolean()
    .optional()
    .describe(
      'Display (block) vs inline TeX metrics; default inline (false). The `$$...$$` sugar sets this true, `$...$` leaves it false.',
    ),
  fill: ContextualColorSchema.optional().describe(
    'Glyph color for this formula segment: CSS color, $color.*/$palette.* token, or weight derived from effective host text color.',
  ),
  opacity: OpacitySchema.optional(),
}).describe(
  'Inline math segment in a mixed line, baseline-aligned to surrounding text. Requires an injected lowerTex capability.',
);

/** 文本与公式混排行配置 */
export const SegmentedLineSchema = strictObject({
  ...TextSegmentSchema.omit({ text: true }).shape,
  segments: array(union([TextSegmentSchema, MathSegmentSchema]))
    .min(1)
    .describe('Text and math segments laid out left-to-right on a shared baseline.'),
}).describe('Mixed line equivalent to inline math string syntax.');

/** 带样式的单行文本配置 */
export const TextLineSchema = strictObject({
  text: string(),
  fill: ContextualColorSchema.optional().describe(
    'Per-line text color: CSS color, $color.*/$palette.* token, or weight derived from effective block text color.',
  ),
  opacity: OpacitySchema.optional(),
  font: FontSchema.optional().describe('Per-line font overrides; missing fields inherit from block-level `font`'),
});

/** 单行文本或混排行配置 */
export const LineSchema = union([string(), TextLineSchema, SegmentedLineSchema]).describe(
  'String lines support inline math sugar.',
);

/** 单串或多行文本块配置 */
export const TextBlockSchema = union([
  string().describe('Newlines are hard line breaks. Math in $...$ or $$...$$ requires lowerTex.'),
  array(LineSchema).min(1),
]);

/** 文本颜色与字体样式配置 */
export const TextVisualSchema = strictObject({
  textColor: union([ContextualColorSchema, literal(NODE_TEXT_COLOR_CONTRAST)])
    .optional()
    .describe(
      'Node text color: CSS color, theme color token ($color.* / $palette.*), [0, 1] master-color weight, or `contrast` (black/white from resolved static fill). Defaults to `$color.foreground.primary` via theme.defaults.',
    ),
  font: FontSchema.optional().describe('Font spec for the inner text label. Missing fields use text defaults.'),
});

/** 文本对齐、行高与折行布局配置 */
export const TextLayoutSchema = strictObject({
  textAlign: TextAlignSchema.optional().describe(
    'Multi-line text alignment within the text block. Omitted fields use middle.',
  ),
  lineHeight: LineHeightSchema.optional().describe(
    'Line height in user units; falls back to `font.size × theme.tokens.font.lineHeight` when omitted.',
  ),
  textWrap: zodEnum(['wrap', 'nowrap'])
    .optional()
    .describe('Automatic line wrapping; hard breaks are always preserved. Defaults to wrap.'),
  textOverflow: strictObject({
    mode: zodEnum(['clip', 'trim', 'ellipsis']),
    maxLines: PositiveIntegerSchema.optional(),
  })
    .optional()
    .describe('Visible line overflow policy and optional physical line count limit.'),
  maxTextWidth: PositiveNumberSchema.optional().describe(
    'Maximum line width in user units for automatic wrapping and inline overflow handling.',
  ),
});

/** 共享文本换行与溢出选项 */
export type IRTextFlow = Pick<ZodInfer<typeof TextLayoutSchema>, 'textWrap' | 'textOverflow'>;

/** 混排文字段 IR 类型 */
export type IRTextSegment = ZodInfer<typeof TextSegmentSchema>;

/** 混排公式段 IR 类型 */
export type IRMathSegment = ZodInfer<typeof MathSegmentSchema>;

/** 带样式的单行文字 IR 类型 */
export type IRTextLine = ZodInfer<typeof TextLineSchema>;

/** 混排行 IR 类型 */
export type IRSegmentedLine = ZodInfer<typeof SegmentedLineSchema>;

/** 行规格 IR 类型 */
export type IRLine = ZodInfer<typeof LineSchema>;

/** 文本块 IR 类型（单字符串或多行 IRLine 数组） */
export type IRTextBlock = ZodInfer<typeof TextBlockSchema>;
