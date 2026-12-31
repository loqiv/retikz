import {
  DrawableInstanceSchema,
  NodeLabelSchema,
  NodeLayoutSchema,
  NodeSchema,
  NodeStyleSchema,
  PathDecorationSchema,
  PathGeometrySchema,
  PathLabelSchema,
  PathStyleSchema,
  PathTransformSchema,
} from '@retikz/core';
import { DataTransformDeclarationSchema } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';
import { JsonObjectSchema, NonBlankStringSchema, NonNegativeIntegerSchema } from '@retikz/foundation';
import type { infer as ZodInfer, ZodType } from 'zod';
import { array, boolean, strictObject, string, union, enum as zodEnum } from 'zod';

import { PlotSegmentProjectionOptionsSchema, ProjectionMode } from '../coordinate';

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

/** 图元实例稳定锚点标识规则 */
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
      'Runtime generator key resolved from PlotLowerOptions.anchorIdGenerators; the function itself is not stored in the IRPlot',
    ),
    prefix: NonBlankStringSchema.optional().describe(
      'Optional id namespace passed to the generator context; defaults to the mark id, or mark.<index> when the mark has no id',
    ),
  }),
]).describe('Mark-scoped stable anchor id rule for generated core Node / Coordinate ids');

/** 图元下沉器引用：可为注册名称简写，或带 JSON 静态参数的严格对象 */
export const MarkLowerReferenceSchema = union([
  NonBlankStringSchema,
  strictObject({
    name: NonBlankStringSchema.describe('Registered MarkLowerDefinition name'),
    params: JsonObjectSchema.optional().describe(
      'Optional JSON-serializable parameters passed to custom MarkLowerDefinition; rejected for built-in mark lower names',
    ),
  }),
]).describe(
  'Optional mark lowering definition reference resolved from definitions.markLowers (built-in names: point, interval, path, link)',
);

/** 构造宿主图元标签的单条/多条联合校验器（支持字符串简写与非空标签列表） */
export const createMarkLabelListSchema = <TSchema extends ZodType>(entrySchema: TSchema, description: string) =>
  union([string(), entrySchema, array(union([string(), entrySchema])).min(1)]).describe(description);

/** 各图元共享的身份、坐标视图与局部变换字段 */
export const markBase = {
  contributeToDomain: boolean()
    .default(true)
    .describe('Include data-space positions in inferred domains; range fractions never contribute'),
  id: NonBlankStringSchema.optional().describe('Optional mark handle used by generated scope and anchor targets'),
  anchorId: AnchorIdSchema.optional().describe(
    'Stable anchor id rule written to generated core Node / Coordinate instances',
  ),
  defaultColorGroup: NonBlankStringSchema.optional().describe(
    'Optional semantic group whose marks share one sequential palette.categorical slot when no explicit color is authored',
  ),
  defaultColorIndex: NonNegativeIntegerSchema.optional().describe(
    'Explicit fallback index in palette.categorical; authored paints and field encodings take precedence',
  ),
  zIndex: DrawableInstanceSchema.shape.zIndex.describe(
    'Core zIndex override applied to the outer mark scope; mark datum zIndex remains a separate style channel',
  ),
  viewId: NonBlankStringSchema.optional().describe(
    'Coordinate view id this mark is projected through; omit to use the plot composition default view',
  ),
  lower: MarkLowerReferenceSchema.optional().describe(
    'Optional registered mark lowering definition name or { name, params } reference; defaults to the built-in lowerer for mark.type',
  ),
  transforms: array(DataTransformDeclarationSchema)
    .optional()
    .describe('Optional mark-local transform pipeline applied after the plot root transform'),
};

/** 几何投影模式（坐标系投影或屏幕直连） */
export const ProjectionModeSchema = zodEnum(ProjectionMode);

const { boundary, animations, rotate, scale, zIndex, paintOnly, pointerEvents } = NodeSchema.shape;

/** 节点类图元共享的基础外观、内外边距与实例属性 */
export const NodeSharedHostPropertiesSchema = strictObject({
  ...NodeStyleSchema.omit({ textColor: true, font: true }).shape,
  ...NodeLayoutSchema.pick({ padding: true, margin: true }).shape,
  boundary,
  animations,
  rotate,
  scale,
  zIndex,
  paintOnly,
  pointerEvents,
});

/** 节点类图元单个标签配置 */
export const MarkNodeLabelSchema = strictObject({
  ...NodeLabelSchema.shape,
  text: NodeLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional().describe(
    'd3-format or UTC d3-time-format specifier for formatted label values',
  ),
}).describe(
  'Plot label attached to a core Node.label host; all geometry fields are inherited from core NodeLabelSchema',
);

/** 节点类图元标签配置（单个或数组） */
export const MarkNodeLabelListSchema = createMarkLabelListSchema(
  MarkNodeLabelSchema,
  'Single or multiple node-host labels; array order is preserved',
);

/** 路径与连线图元共享的基础外观与变换属性 */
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

/** 描边路径类图元共享的宿主外观、装饰与圆角属性 */
export const StrokePathSharedHostPropertiesSchema = strictObject({
  ...PathSharedHostPropertiesSchema.shape,
  ...PathDecorationSchema.omit({ label: true }).shape,
  ...PathGeometrySchema.pick({ cornerRadius: true }).shape,
});

/** 路径类图元单个标签配置 */
export const MarkPathLabelSchema = strictObject({
  ...PathLabelSchema.shape,
  text: PathLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional().describe(
    'd3-format or UTC d3-time-format specifier for formatted label values',
  ),
}).describe(
  'Plot label attached to a path-like PathLabel host; all geometry fields are inherited from core PathLabelSchema',
);

/** 路径类图元标签配置（单个或数组） */
export const MarkPathLabelListSchema = createMarkLabelListSchema(
  MarkPathLabelSchema,
  'Single or multiple path-host labels; array order is preserved',
);

/** 图元锚点标识规则配置 */
export type IRPlotAnchorId = ZodInfer<typeof AnchorIdSchema>;

/** 图元下沉器序列化引用（字符串名称或 `{ name, params? }` 对象） */
export type IRPlotMarkLowerReference = ZodInfer<typeof MarkLowerReferenceSchema>;

/** 与 Core NodeLabelSchema 对齐的宿主数据项标签配置 */
export type IRPlotMarkNodeLabel = ZodInfer<typeof MarkNodeLabelSchema>;

/** 单个或数组形式的节点标签声明 */
export type IRPlotMarkNodeLabelList = ZodInfer<typeof MarkNodeLabelListSchema>;

/** 与 Core PathLabelSchema 对齐的路径类宿主标签配置 */
export type IRPlotMarkPathLabel = ZodInfer<typeof MarkPathLabelSchema>;

/** 单个或数组形式的路径标签声明 */
export type IRPlotMarkPathLabelList = ZodInfer<typeof MarkPathLabelListSchema>;

/** 构造一维轨迹或连线图元的投影模式与坐标投影选项字段片 */
export const createSegmentProjectionProperties = (projectionDescription: string, optionsDescription: string) => ({
  projection: ProjectionModeSchema.optional().describe(projectionDescription),
  projectionOptions: PlotSegmentProjectionOptionsSchema.optional().describe(optionsDescription),
});
