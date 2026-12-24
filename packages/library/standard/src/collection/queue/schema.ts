import { CompositeBaseSchema, NodeSchema, ScopePropertiesSchema } from '@retikz/core';
import type { IRScopeProperties } from '@retikz/core';
import { JsonValueSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { array, boolean, enum as zodEnum, literal, never, strictObject, string, union } from 'zod';
import type { ZodUnion, input } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import { SurfaceSchema } from '../../presentation/surface';
import { DataExpandSchema } from '../_cell/data';
import {
  LinearCellSkeletonSchema,
  refineLinearCellIds,
  CellSchema,
  CellDefaultSchema,
  OpenBorderSchema,
  CollectionArrowSchema,
} from '../_cell/schema';
import type { IRCell } from '../_cell/schema';
import { CollectionDirection, StandardCollectionType } from '../constants';

/** 校验队列的排列布局配置，包含队首到队尾的排列方向（`direction` 默认 `'right'`）与相邻单元格间距（`gap` 默认 `8`） */
export const QueueLayoutSchema = strictObject({
  direction: zodEnum(CollectionDirection).default(CollectionDirection.Right).describe('Direction from front to back.'),
  gap: NonNegativeNumberSchema.default(8).describe('Distance between adjacent cells.'),
});

const QueueBaseSchema = CompositeBaseSchema.extend({
  namespace: literal(STANDARD_NAMESPACE).describe('Standard collection namespace.'),
  type: literal(StandardCollectionType.Queue).describe('Static queue discriminator.'),
  ...ScopePropertiesSchema.shape,
  label: NodeSchema.shape.label,
  arrow: CollectionArrowSchema,
  border: union([boolean(), OpenBorderSchema])
    .default(true)
    .describe('Two separate side borders with both ends open; false hides the border without changing padding.'),
  padding: SurfaceSchema.shape.padding
    .unwrap()
    .default(8)
    .describe('Space around the cell envelope, independent of cell padding and border visibility.'),
  layout: QueueLayoutSchema.optional().describe('Collection direction and spacing.'),
  defaultCell: CellDefaultSchema.optional(),
});

/** 队列的显式单元格输入分支 */
const QueueItemsSchema = QueueBaseSchema.extend({
  items: array(union([string(), CellSchema])).describe('Cells ordered from front to back.'),
  data: never().optional(),
  skeleton: never().optional(),
  dataExpand: never().optional(),
});

/** 队列的 JSON 数据输入分支 */
const QueueDataSchema = QueueBaseSchema.extend({
  data: array(JsonValueSchema).readonly().describe('JSON values ordered from front to back.'),
  items: never().optional(),
  skeleton: never().optional(),
  dataExpand: DataExpandSchema,
});

/** 队列的骨架占位输入分支 */
const QueueSkeletonInputSchema = QueueBaseSchema.extend({
  skeleton: LinearCellSkeletonSchema,
  items: never().optional(),
  data: never().optional(),
  dataExpand: never().optional(),
});

/**
 * 校验队列（Queue）组件的完整声明输入，按队首到队尾顺序接收显式单元格（`items`）、JSON 数据（`data`）或骨架占位（`skeleton`）三种互斥数据源
 * @description 校验显式单元格的 `id` 在同一队列内不重复
 */
export const QueueSchema: ZodUnion<
  readonly [typeof QueueItemsSchema, typeof QueueDataSchema, typeof QueueSkeletonInputSchema]
> = union([QueueItemsSchema, QueueDataSchema, QueueSkeletonInputSchema])
  .superRefine(refineLinearCellIds)
  .describe(
    'Cells run from front to back. Operation arrows belong to the queue, not the cells or border. Set arrow.input or arrow.output with style for the path and arrowDetail for its tip.',
  );

/** 队列排列方向与相邻单元格间距的声明配置 */
export type IRQueueLayout = input<typeof QueueLayoutSchema>;

/** 队列两侧开放边框的路径外观配置 */
export type IRQueueBorder = input<typeof OpenBorderSchema>;

/** 队列不含真实数据时的骨架占位配置，可按数量生成空白格或按文本生成符号格 */
export type IRQueueSkeleton = input<typeof LinearCellSkeletonSchema>;

/** 队列（Queue）组件的声明式输入类型，单元格按队首到队尾顺序排列，支持 `items`、`data`、`skeleton` 三种互斥数据源并继承容器作用域属性 */
export type IRQueue = Omit<
  input<typeof QueueSchema>,
  keyof IRScopeProperties | 'items' | 'data' | 'skeleton' | 'dataExpand'
> &
  IRScopeProperties &
  (
    | {
        /** 显式声明的单元格数组，按队首到队尾排列，最后一项为队尾 */
        items: Array<string | IRCell>;
        data?: never;
        skeleton?: never;
        dataExpand?: never;
      }
    | {
        /** 按队首到队尾排列的 JSON 数据数组，嵌套结构按 `dataExpand` 决定是否展开 */
        data: NonNullable<input<typeof QueueSchema>['data']>;
        items?: never;
        skeleton?: never;
        /**
         * 控制单元格内嵌套 JSON 对象与数组的展开方式，为 `true` 时展开全部非空嵌套结构，为 `false` 时保持文本形式，也可传数组仅展开指定类型
         * @default true
         */
        dataExpand?: input<typeof QueueSchema>['dataExpand'];
      }
    | {
        /** 不含真实数据的队列骨架配置，用于生成空白格或符号占位格 */
        skeleton: IRQueueSkeleton;
        items?: never;
        data?: never;
        dataExpand?: never;
      }
  );
