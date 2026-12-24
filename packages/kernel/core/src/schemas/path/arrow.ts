import type { ValueOf, OpenString } from '@retikz/foundation';
import { createOpenStringSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { MarkStyleSchema } from './mark';

/** 箭头默认尺寸（length / width 的 fallback） */
export const ARROW_MARKER_DEFAULT_SIZE = 8;

/** 空心 shape 描边默认粗细（strokeWidth fallback） */
export const ARROW_MARKER_HOLLOW_DEFAULT_LINE_WIDTH = 1.5;

/** 内置箭头形状名称 */
export const BuiltinArrowShape = {
  Normal: 'normal',
  Open: 'open',
  Stealth: 'stealth',
  OpenStealth: 'openStealth',
  Circle: 'circle',
  OpenCircle: 'openCircle',
} as const;

export type BuiltinArrowShape = ValueOf<typeof BuiltinArrowShape>;

/** 箭头形状名称，支持内置名称和已注册的自定义名称 */
export type ArrowShape = OpenString<BuiltinArrowShape>;

/** 箭头默认形状 */
export const DEFAULT_ARROW_SHAPE = BuiltinArrowShape.Stealth;

/** 内置或自定义箭头形状名称 */
export const ArrowShapeSchema = createOpenStringSchema(BuiltinArrowShape).describe(
  'Arrow shape provider name: a Core built-in or a custom name registered via CompileOptions.arrows.',
);

/** 箭头形状、尺寸与视觉样式 */
export const ArrowStyleSchema = MarkStyleSchema.extend({
  shape: ArrowShapeSchema.optional(),
});

/** 路径端点箭头样式与重叠配置 */
export const PathArrowEndSchema = ArrowStyleSchema.extend({
  endpointOverlap: NormalizedFractionSchema.optional().describe('Endpoint contact overlap ratio. Defaults to zero.'),
});

/** 路径起终点箭头配置 */
export const PathArrowSchema = strictObject({
  start: PathArrowEndSchema.optional().describe('Arrow at the start of the path.'),
  end: PathArrowEndSchema.optional().describe('Arrow at the end of the path.'),
});

/** 路径级共享箭头与逐端覆盖配置 */
export const ArrowDetailSchema = ArrowStyleSchema.extend({
  start: PathArrowEndSchema.optional(),
  end: PathArrowEndSchema.optional(),
}).describe(
  'Path-level arrow detail. Top-level fields are shared defaults for both ends; `start` / `end` override them per field.',
);

/** 箭头形状、尺寸与视觉样式 */
export type IRArrowStyle = ZodInfer<typeof ArrowStyleSchema>;

/** 端点箭头的外观与接触重叠配置 */
export type IRPathArrowEnd = ZodInfer<typeof PathArrowEndSchema>;

/** 路径起点与终点的箭头配置 */
export type IRPathArrow = ZodInfer<typeof PathArrowSchema>;

/** Path 级箭头详细配置 */
export type IRArrowDetail = ZodInfer<typeof ArrowDetailSchema>;
