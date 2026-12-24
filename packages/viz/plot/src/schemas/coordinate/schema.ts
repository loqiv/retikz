import { JsonObjectSchema, JsonValueSchema, NonBlankStringSchema } from '@retikz/foundation';
import { discriminatedUnion, looseObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { BuiltinPlotCoordinate } from './constants';
import { Cartesian1DSchema, Polar1DSchema } from './coordinate-1d';
import {
  Cartesian2DSchema,
  Polar2DCellProjectionSchema,
  Polar2DSchema,
  Polar2DSegmentProjectionSchema,
} from './coordinate-2d';

/** 校验自定义坐标操作的开放配置，具体约束由匹配的运行时定义处理 */
export const CustomCoordinateSchema = looseObject({
  type: NonBlankStringSchema.refine(type => !Object.values(BuiltinPlotCoordinate).some(builtin => builtin === type), {
    message: 'custom coordinate type must not collide with a built-in coordinate type',
  }).describe(
    'Discriminator: custom coordinate operation type; must be a non-blank, non-built-in identifier registered through options.definitions.coordinates',
  ),
})
  .catchall(JsonValueSchema)
  .describe(
    'Custom coordinate operation: type is any non-built-in identifier; its config is validated at lowering time against the matching CoordinateDefinition supplied via options.definitions.coordinates. Position roles come from the definition, not the operation.',
  );

/** 校验内置一维、二维笛卡尔或极坐标配置 */
export const PlotCoordinateSchema = discriminatedUnion('type', [
  Cartesian2DSchema,
  Polar2DSchema,
  Cartesian1DSchema,
  Polar1DSchema,
]).describe('Built-in coordinate-system union: cartesian2D | polar2D | cartesian1D | polar1D');

/** 校验内置坐标配置或运行时定义支持的自定义坐标操作 */
export const PlotCoordinateOperationSchema = union([PlotCoordinateSchema, CustomCoordinateSchema]).describe(
  'Coordinate operation union: built-in coordinate configs plus custom type open config operations validated by a runtime CoordinateDefinition',
);

/** 校验内置单元投影覆盖配置或由当前坐标系定义校验的开放 JSON 投影配置 */
export const PlotCellProjectionSchema = union([Polar2DCellProjectionSchema, JsonObjectSchema]).describe(
  'Coordinate cell projection overrides: built-in coordinate cell options or open JSON object validated by the active CoordinateDefinition',
);

/** 校验内置线段/轨迹投影覆盖配置或由当前坐标系定义校验的开放 JSON 投影配置 */
export const PlotSegmentProjectionSchema = union([Polar2DSegmentProjectionSchema, JsonObjectSchema]).describe(
  'Coordinate segment/polyline projection overrides: built-in coordinate segment options or open JSON object validated by the active CoordinateDefinition',
);

/** 内置坐标系配置（cartesian2D、polar2D、cartesian1D 或 polar1D） */
export type IRPlotCoordinate = ZodInput<typeof PlotCoordinateSchema>;

/** 自定义坐标系配置，其投影行为由运行时 `CoordinateDefinition` 提供 */
export type IRPlotCustomCoordinate = ZodInfer<typeof CustomCoordinateSchema>;

/** 坐标系配置，包含内置坐标系或自定义坐标系 */
export type IRPlotCoordinateOperation = IRPlotCoordinate | IRPlotCustomCoordinate;

/** 单元投影覆盖配置：内置坐标系单元投影选项或自定义坐标系开放 JSON 对象 */
export type IRPlotCellProjection = ZodInput<typeof PlotCellProjectionSchema>;

/** 线段与轨迹投影覆盖配置：内置坐标系线段投影选项或自定义坐标系开放 JSON 对象 */
export type IRPlotSegmentProjection = ZodInput<typeof PlotSegmentProjectionSchema>;
