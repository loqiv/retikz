import type { ValueOf } from '@retikz/foundation';
import { NormalizedFractionSchema } from '@retikz/foundation';
import { strictObject, union, enum as zodEnum, literal, boolean } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { Side } from '../../shared';
import { SpacingScalarSchema } from '../style/primitives';
import { buildLabelVisualStyleShape } from '../text/label';
import { TextBlockSchema } from '../text/text';
import { PathPositionGeometrySchema, PathPositionModeSchema } from './position';

/** 路径标签沿段的位置关键字 */
export const PathLabelPosition = {
  /** 段起点 */
  AtStart: 'at-start',
  /** 非常靠近段起点 */
  VeryNearStart: 'very-near-start',
  /** 靠近段起点 */
  NearStart: 'near-start',
  /** 段中点 */
  Midway: 'midway',
  /** 靠近段终点 */
  NearEnd: 'near-end',
  /** 非常靠近段终点 */
  VeryNearEnd: 'very-near-end',
  /** 段终点 */
  AtEnd: 'at-end',
} as const;

/** 路径标签沿段的位置关键字取值 */
export type PathLabelPosition = ValueOf<typeof PathLabelPosition>;

/** 附着于路径的文本标签配置 */
export const PathLabelSchema = strictObject({
  ...buildLabelVisualStyleShape({
    textColor: 'Label text color; falls back to theme/scope label defaults, path color, then currentColor.',
    opacity: 'Label-only opacity, multiplied with the owning path opacity.',
    font: 'Label font overrides. Missing fields inherit from theme/scope label defaults.',
  }),
  text: TextBlockSchema.describe('Text at the sampled position.'),
  position: union([zodEnum(PathLabelPosition), NormalizedFractionSchema])
    .optional()
    .describe(
      'Normalized position within the host path or step: keyword or number. Interpreted using positionMode and positionGeometry.',
    ),
  positionMode: PathPositionModeSchema.optional().describe(
    'Normalized position interpretation. Defaults to step after label defaults are merged.',
  ),
  positionGeometry: PathPositionGeometrySchema.optional().describe(
    'Geometry before or after corner rounding. When omitted after inheritance, step uses original and length uses rounded.',
  ),
  side: union([zodEnum(Side), literal('center')])
    .optional()
    .describe(
      'Side relative to the label anchor; center places text on the path independently of sloped. Omitted values use top, or center when sloped is true.',
    ),
  sloped: boolean().optional().describe('Rotate along the sampled tangent.'),
  keepUpright: boolean()
    .optional()
    .describe('Flip upside-down sloped labels by 180° before applying side offset. Defaults to true.'),
  interrupt: boolean()
    .optional()
    .describe(
      'Whether this label requests a gap in the path stroke. When omitted, centered labels on unfilled paths interrupt automatically.',
    ),
  gap: SpacingScalarSchema.optional().describe(
    'Extra clearance per side of an interrupted stroke gap (number or $spacing.*). Defaults to $spacing.sm (4).',
  ),
  distance: SpacingScalarSchema.optional().describe(
    'Side offset distance (number or $spacing.*). Defaults to $spacing.sm (4).',
  ),
}).describe('Text positioned from a sample on the host centerline.');

/** 路径类几何共用的标签 IR 类型 */
export type IRPathLabel = ZodInfer<typeof PathLabelSchema>;
