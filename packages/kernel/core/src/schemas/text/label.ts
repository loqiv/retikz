import { union, strictObject, enum as zodEnum, number, boolean } from 'zod';
import type { input as ZodInput } from 'zod';

import { ContextualColorSchema } from '../style/graphic';
import { OpacitySchema, SpacingScalarSchema } from '../style/primitives';
import { FontSchema } from './font';
import { TextBlockSchema, TextAlignSchema, TextLayoutSchema } from './text';

/** 构建标签共用的视觉字段校验器，并允许调用方覆盖字段的英文契约描述 */
export const buildLabelVisualStyleShape = (descriptions: LabelVisualStyleDescriptionOverrides = {}) => ({
  ...TextLayoutSchema.shape,
  textColor: ContextualColorSchema.optional().describe(
    descriptions.textColor ?? 'Label text color override. Missing values inherit from host defaults.',
  ),
  opacity: OpacitySchema.optional().describe(descriptions.opacity ?? 'Multiplies the host opacity.'),
  font: FontSchema.optional().describe(
    descriptions.font ?? 'Label font overrides. Missing fields inherit from host defaults.',
  ),
});

/** 标签通用视觉样式配置 */
export const LabelVisualStyleSchema = strictObject(buildLabelVisualStyleShape()).describe(
  'Shared visual style fields for node labels and geometry labels.',
);

/** 宿主边界共享标签配置 */
export const BoundaryLabelSchema = strictObject({
  ...buildLabelVisualStyleShape(),
  text: TextBlockSchema,
  align: TextAlignSchema.default('middle').describe('Alignment along the attachment tangent.'),
  placement: zodEnum(['outside', 'inside']).default('outside').describe('Side of the boundary support line.'),
  distance: SpacingScalarSchema.optional().describe(
    'Gap from the support line to the rotated label box (non-negative number or $spacing.xs..xl); falls back to path.label.distance or 4.',
  ),
  rotate: union([
    zodEnum(['none', 'radial', 'tangent']),
    number().describe('Degrees clockwise in host-local coordinates.'),
  ])
    .default('none')
    .describe('Text rotation: none, outward radial, radial plus 90 degrees, or an explicit angle.'),
  keepUpright: boolean().default(false).describe('Flip upside-down text in host-local coordinates.'),
}).describe('Shared label attached to a host-provided boundary frame.');

/** 允许调用方替换的标签字段说明 */
type LabelVisualStyleDescriptionOverrides = Partial<Record<'textColor' | 'opacity' | 'font', string>>;

export type IRBoundaryLabel = ZodInput<typeof BoundaryLabelSchema>;
