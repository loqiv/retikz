import { JsonValueSchema, NonBlankStringSchema } from '@retikz/foundation';
import { discriminatedUnion, looseObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { BuiltinPlotCoordinate } from './constants';
import { Cartesian1DSchema, Polar1DSchema } from './coordinate-1d';
import { Cartesian2DSchema, Polar2DSchema } from './coordinate-2d';

const CustomCoordinateObjectSchema = looseObject({
  type: NonBlankStringSchema.refine(type => !Object.values(BuiltinPlotCoordinate).some(builtin => builtin === type), {
    message: 'custom coordinate type must not collide with a built-in coordinate type',
  }).describe(
    'Discriminator: custom coordinate operation type; must be a non-blank, non-built-in identifier registered through options.definitions.coordinates',
  ),
});

/** 校验自定义坐标操作的开放配置，具体约束由匹配的运行时定义处理 */
export const CustomCoordinateSchema = CustomCoordinateObjectSchema.catchall(JsonValueSchema).describe(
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

/** 内置坐标系配置（cartesian2D、polar2D、cartesian1D 或 polar1D） */
export type IRPlotCoordinate = ZodInput<typeof PlotCoordinateSchema>;

/** 自定义坐标系配置，其投影行为由运行时 `CoordinateDefinition` 提供 */
export type IRPlotCustomCoordinate = ZodInfer<typeof CustomCoordinateSchema>;

/** 坐标系配置，包含内置坐标系或自定义坐标系 */
export type IRPlotCoordinateOperation = IRPlotCoordinate | IRPlotCustomCoordinate;
