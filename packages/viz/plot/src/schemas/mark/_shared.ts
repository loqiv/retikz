import { DrawableInstanceSchema, NodeLabelSchema } from '@retikz/core';
import { DataTransformDeclarationSchema } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, number, strictObject, string, union } from 'zod';

import { DEFAULT_CONTRIBUTE_TO_DOMAIN } from '../../shared';

/** 内置图元类型常量 */
export const PlotMark = {
  /** 零维点图元：在坐标位置绘制散点、符号或文本节点 */
  Point: 'point',
  /** 一维路径图元：按顺序连接点列或端点，用于折线、曲线、面积、丝带或闭合轮廓 */
  Path: 'path',
  /** 区间图元：将各位置角色的区间积经坐标系投影为条形、矩形、扇区或色块 */
  Interval: 'interval',
} as const;

/** 校验根变换之后执行、仅供当前标记消费的数据变换序列 */
export const MarkTransformSchema = array(DataTransformDeclarationSchema).describe(
  'Mark-local transform pipeline applied after the plot root transform to derive rows consumed only by this mark',
);

/** 各图元共享的身份、坐标视图与局部变换字段 */
export const markBase = {
  contributeToDomain: boolean()
    .default(DEFAULT_CONTRIBUTE_TO_DOMAIN)
    .optional()
    .describe('Include data-space positions in inferred domains; edges never contribute'),
  id: NonBlankStringSchema.optional().describe('Optional mark handle used by generated scope and anchor targets'),
  defaultColorGroup: NonBlankStringSchema.optional().describe(
    'Optional semantic group whose marks share one sequential palette.series slot when no explicit color is authored',
  ),
  defaultColorIndex: number()
    .int()
    .nonnegative()
    .optional()
    .describe('Explicit fallback index in palette.series; authored paints and field encodings take precedence'),
  zIndex: DrawableInstanceSchema.shape.zIndex.describe(
    'Core zIndex override applied to the outer mark scope; mark datum zIndex remains a separate style channel',
  ),
  coordinateView: NonBlankStringSchema.optional().describe(
    'Coordinate view id this mark is projected through; omit to use the plot composition default view',
  ),
  transforms: MarkTransformSchema.optional().describe(
    'Optional mark-local transform pipeline applied after the plot root transform',
  ),
};

/** 校验生成 Core 节点或坐标标识的标记局部稳定锚点规则 */
export const AnchorIdSchema = strictObject({
  prefix: NonBlankStringSchema.optional().describe(
    'Optional id namespace under the current plot; defaults to the mark id, or mark.<index> when the mark has no id',
  ),
  template: NonBlankStringSchema.optional().describe(
    'JSON-safe id template supporting {plotId}, {markId}, {markIndex}, {index}, and {field:name} placeholders',
  ),
  generator: NonBlankStringSchema.optional().describe(
    'Runtime generator key resolved from PlotsLoweringOptions.anchorIdGenerators; the function itself is not stored in the IRPlot',
  ),
})
  .refine(
    spec => spec.template === undefined || spec.generator === undefined,
    'anchorId template and generator are mutually exclusive',
  )
  .describe('Mark-scoped stable anchor id rule for generated core Node / Coordinate ids');

/** 校验附着于 Core 节点宿主的标签，几何字段复用节点标签契约 */
export const MarkNodeLabelSchema = strictObject({
  ...NodeLabelSchema.shape,
  text: NodeLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional(),
})
  .refine(label => label.placement !== 'inside' || !label.pin, {
    path: ['pin'],
    error: 'Node label pin is only supported for outside placement.',
  })
  .describe(
    'Plot label attached to a core Node.label host; all geometry fields are inherited from core NodeLabelSchema',
  );

/** 校验单个或按声明顺序排列的节点宿主标签 */
export const MarkNodeLabelListSchema = union([
  string(),
  MarkNodeLabelSchema,
  array(union([string(), MarkNodeLabelSchema])).min(1),
]).describe('Single or multiple node-host labels; array order is preserved');

/** 校验图元锚点标识来源是否合法；字段绑定、模板与运行时生成器三者互斥，全省略或仅指定一项时返回 true */
export const hasValidAnchorSource = (mark: {
  properties?: { anchorId?: { template?: string; generator?: string } };
  encodings?: { anchorId?: string };
}): boolean => {
  const rule = mark.properties?.anchorId;
  const field = mark.encodings?.anchorId;
  if (rule === undefined && field === undefined) return true;
  return [field, rule?.template, rule?.generator].filter(value => value !== undefined).length === 1;
};

/** 内置图元类型取值 */
export type PlotMark = ValueOf<typeof PlotMark>;

/** 图元局部数据变换序列 */
export type IRPlotMarkTransform = ZodInfer<typeof MarkTransformSchema>;

/** 图元锚点标识规则配置 */
export type IRPlotAnchorId = ZodInfer<typeof AnchorIdSchema>;

/** 与 Core NodeLabelSchema 对齐的宿主数据项标签配置 */
export type IRPlotMarkNodeLabel = ZodInfer<typeof MarkNodeLabelSchema>;

/** 单个或数组形式的节点标签声明 */
export type IRPlotMarkNodeLabelList = ZodInfer<typeof MarkNodeLabelListSchema>;
