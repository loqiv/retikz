import { GraphicElementOpacitySchema, NodeSchema, Side, TextBlockSchema } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { LayoutAlignment, LayoutArtifactRectSchema } from '@retikz/layout';
import { LegendSchema, SurfaceSchema } from '@retikz/standard/presentation';
import { enum as zodEnum, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

/** Diagram 外框的基础字段契约，供实例 `frame` 与主题默认值片段复用 */
export const LaneFrameBaseSchema = strictObject({
  legendPosition: zodEnum(Side).optional().describe('Physical side where the explicit Legend is docked.'),
  legendAlign: zodEnum([LayoutAlignment.Start, LayoutAlignment.Center, LayoutAlignment.End])
    .optional()
    .describe('Legend alignment along the tangent axis of its docking side.'),
  titleDescriptionGap: NonNegativeNumberSchema.optional().describe(
    'Physical gap between title and description when both regions exist.',
  ),
  headingMainGap: NonNegativeNumberSchema.optional().describe(
    'Physical gap between the non-empty heading and main drawing region.',
  ),
  drawingLegendGap: NonNegativeNumberSchema.optional().describe(
    'Physical gap between the drawing core and an explicit Legend.',
  ),
  padding: SurfaceSchema.shape.padding
    .unwrap()
    .optional()
    .describe('Standard Surface padding input for the complete Diagram.'),
  background: SurfaceSchema.shape.background.describe('Standard Surface background for the complete Diagram.'),
  border: SurfaceSchema.shape.border.describe('Standard Surface border for the complete Diagram.'),
  cornerRadius: SurfaceSchema.shape.cornerRadius
    .unwrap()
    .optional()
    .describe('Standard Surface corner radius for the complete Diagram.'),
  overflow: SurfaceSchema.shape.overflow.unwrap().optional().describe('Standard Surface content overflow policy.'),
});

/** 校验 Diagram 实例外框覆盖配置（含图例停靠、区域间距与 Surface 样式），至少包含一项字段 */
export const LaneFrameSchema = LaneFrameBaseSchema.refine(value => Object.keys(value).length > 0, {
  message: 'Diagram frame must contain at least one field.',
}).describe('Diagram instance-level arrangement, spacing, and Surface overrides.');

/** 可 JSON 序列化的 Diagram 外框覆盖配置 */
export type IRLaneFrame = ZodInfer<typeof LaneFrameSchema>;

/** 外框和区域的分配与可见边界，坐标系由具体图类型指定 */
export const createLaneArtifactBoundsSchema = (drawing: string) =>
  strictObject({
    allocationBounds: LayoutArtifactRectSchema.describe(`Final allocation rectangle in ${drawing}-local coordinates.`),
    visualBounds: LayoutArtifactRectSchema.describe(`Conservative visual rectangle in ${drawing}-local coordinates.`),
  });

/** 校验图示标题或说明区域的块级文本样式覆盖 */
const LanePresentationTextStyleSchema = strictObject({
  textColor: NodeSchema.shape.style.unwrap().shape.textColor,
  font: NodeSchema.shape.style.unwrap().shape.font,
  opacity: GraphicElementOpacitySchema.shape.opacity,
}).describe('Block-level style overrides for one Diagram presentation text region.');

/** 校验图示标题或说明区域的块级文本排版覆盖 */
const LanePresentationTextLayoutSchema = strictObject({
  textAlign: NodeSchema.shape.layout.unwrap().shape.textAlign,
  lineHeight: NodeSchema.shape.layout.unwrap().shape.lineHeight,
  maxTextWidth: NodeSchema.shape.layout.unwrap().shape.maxTextWidth,
}).describe('Block-level layout overrides for one Diagram presentation text region.');

/** 校验图示标题或说明文本区，包含内容与可选的块级样式及排版覆盖 */
export const LanePresentationTextSchema = strictObject({
  text: TextBlockSchema.describe('Required Core TextBlock used as the presentation region content.'),
  style: LanePresentationTextStyleSchema.optional().describe('Optional text region style overrides.'),
  layout: LanePresentationTextLayoutSchema.optional().describe('Optional text region layout overrides.'),
}).describe('Diagram presentation text region with content and block-level formatting.');

/** 校验图示展示区配置（标题、说明与显式图例），至少包含一个区域 */
export const LanePresentationSchema = strictObject({
  title: LanePresentationTextSchema.optional().describe('Optional title text region.'),
  description: LanePresentationTextSchema.optional().describe('Optional description text region.'),
  legend: LegendSchema.optional().describe('Optional explicit Standard Legend shown beside the drawing core.'),
})
  .refine(value => Object.keys(value).length > 0, { message: 'Diagram presentation must contain at least one region.' })
  .describe('Diagram presentation regions outside a concrete drawing core.');

/** 可 JSON 序列化的图示文本区配置（标题或说明） */
export type IRLanePresentationText = ZodInfer<typeof LanePresentationTextSchema>;

/** 可 JSON 序列化的图示展示区配置 */
export type IRLanePresentation = ZodInfer<typeof LanePresentationSchema>;
