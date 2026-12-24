import {
  DrawableInstanceSchema,
  NodeLabelSchema,
  PathLabelSchema,
  PathStyleSchema,
  PathTransformSchema,
} from '@retikz/core';
import { DataTransformDeclarationSchema } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, number, strictObject, string, union } from 'zod';

/** 图元类型常量 */
export const PlotMark = {
  /** 零维点图元：在坐标位置绘制散点、符号或文本节点 */
  Point: 'point',
  /** 集合型路径图元：按顺序连接多行顶点，用于折线、曲线、面积或雷达轮廓 */
  Path: 'path',
  /** 逐行连接图元：每行绘制独立两点连线、显式步骤路径或中心线丝带 */
  Link: 'link',
  /** 区间图元：将各位置角色的区间积经坐标系投影为条形、矩形、扇区或色块 */
  Interval: 'interval',
} as const;

/** 图元类型取值 */
export type PlotMark = ValueOf<typeof PlotMark>;

/** 校验生成 Core 节点或坐标标识的标记局部稳定锚点规则 */
export const AnchorIdSchema = union([
  strictObject({
    field: NonBlankStringSchema.describe('Data field path providing the per-row anchor identity'),
    prefix: NonBlankStringSchema.optional().describe(
      'Optional id namespace under the current plot; defaults to the mark id, or mark.<index> when the mark has no id',
    ),
  }),
  strictObject({
    template: NonBlankStringSchema.describe(
      'JSON-safe id template supporting {plotId}, {markId}, {markIndex}, {index}, and {field:name} placeholders',
    ),
  }),
  strictObject({
    generator: NonBlankStringSchema.describe(
      'Runtime generator key resolved from PlotsLoweringOptions.anchorIdGenerators; the function itself is not stored in the IRPlot',
    ),
    prefix: NonBlankStringSchema.optional().describe(
      'Optional id namespace passed to the generator context; defaults to the mark id, or mark.<index> when the mark has no id',
    ),
  }),
]).describe('Mark-scoped stable anchor id rule for generated core Node / Coordinate ids');

/** 各图元共享的身份、坐标视图与局部变换字段 */
export const markBase = {
  contributeToDomain: boolean()
    .default(true)
    .describe('Include data-space positions in inferred domains; edges never contribute'),
  id: NonBlankStringSchema.optional().describe('Optional mark handle used by generated scope and anchor targets'),
  anchorId: AnchorIdSchema.optional().describe(
    'Stable anchor id rule written to generated core Node / Coordinate instances',
  ),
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
  transforms: array(DataTransformDeclarationSchema)
    .optional()
    .describe('Optional mark-local transform pipeline applied after the plot root transform'),
};

/** 校验附着于 Core 节点宿主的标签，几何字段复用节点标签契约 */
export const MarkNodeLabelSchema = strictObject({
  ...NodeLabelSchema.shape,
  text: NodeLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional(),
}).describe(
  'Plot label attached to a core Node.label host; all geometry fields are inherited from core NodeLabelSchema',
);

/** 校验单个或按声明顺序排列的节点宿主标签 */
export const MarkNodeLabelListSchema = union([
  string(),
  MarkNodeLabelSchema,
  array(union([string(), MarkNodeLabelSchema])).min(1),
]).describe('Single or multiple node-host labels; array order is preserved');

/** 路径与连接图元共享的 Core Path 宿主外观、变换与实例属性 */
export const PathSharedHostPropertiesSchema = strictObject({
  ...PathStyleSchema.shape,
  ...PathTransformSchema.shape,
  ...DrawableInstanceSchema.pick({
    animations: true,
    zIndex: true,
    paintOnly: true,
    pointerEvents: true,
  }).shape,
});

/** 校验附着于路径宿主的标签，几何字段复用 Core 路径标签契约 */
export const MarkPathLabelSchema = strictObject({
  ...PathLabelSchema.shape,
  text: PathLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional(),
}).describe(
  'Plot label attached to a path-like PathLabel host; all geometry fields are inherited from core PathLabelSchema',
);

/** 校验单个或按声明顺序排列的路径宿主标签 */
export const MarkPathLabelListSchema = union([
  string(),
  MarkPathLabelSchema,
  array(union([string(), MarkPathLabelSchema])).min(1),
]).describe('Single or multiple path-host labels; array order is preserved');

/** 图元锚点标识规则配置 */
export type IRPlotAnchorId = ZodInfer<typeof AnchorIdSchema>;

/** 与 Core NodeLabelSchema 对齐的宿主数据项标签配置 */
export type IRPlotMarkNodeLabel = ZodInfer<typeof MarkNodeLabelSchema>;

/** 单个或数组形式的节点标签声明 */
export type IRPlotMarkNodeLabelList = ZodInfer<typeof MarkNodeLabelListSchema>;

/** 与 Core PathLabelSchema 对齐的路径类宿主标签配置 */
export type IRPlotMarkPathLabel = ZodInfer<typeof MarkPathLabelSchema>;

/** 单个或数组形式的路径标签声明 */
export type IRPlotMarkPathLabelList = ZodInfer<typeof MarkPathLabelListSchema>;
