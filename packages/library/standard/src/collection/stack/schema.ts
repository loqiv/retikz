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

/** 校验栈的堆叠布局配置，包含栈底到栈顶的方向（`direction` 默认 `'up'`）、是否对调操作箭头侧向（`reverseArrows` 默认 `false`）与相邻单元格间距（`gap` 默认 `8`） */
export const StackLayoutSchema = strictObject({
  direction: zodEnum(CollectionDirection).default(CollectionDirection.Up).describe('Direction from bottom to top.'),
  reverseArrows: boolean().default(false).describe('Swap operation arrow sides without changing flow or cell order.'),
  gap: NonNegativeNumberSchema.default(8).describe('Distance between adjacent cells.'),
});

const StackBaseSchema = CompositeBaseSchema.extend({
  namespace: literal(STANDARD_NAMESPACE).describe('Standard collection namespace.'),
  type: literal(StandardCollectionType.Stack).describe('Static stack discriminator.'),
  ...ScopePropertiesSchema.shape,
  label: NodeSchema.shape.label,
  arrow: CollectionArrowSchema,
  border: union([boolean(), OpenBorderSchema])
    .default(true)
    .describe('Open three-sided border; false hides the border without changing padding.'),
  padding: SurfaceSchema.shape.padding
    .unwrap()
    .default(8)
    .describe('Space around the cell envelope, independent of cell padding and border visibility.'),
  layout: StackLayoutSchema.optional().describe('Collection direction and spacing.'),
  defaultCell: CellDefaultSchema.optional(),
});

/** 栈的显式单元格输入分支 */
const StackItemsSchema = StackBaseSchema.extend({
  items: array(union([string(), CellSchema])).describe('Cells ordered from bottom to top.'),
  data: never().optional(),
  skeleton: never().optional(),
  dataExpand: never().optional(),
});

/** 栈的 JSON 数据输入分支 */
const StackDataSchema = StackBaseSchema.extend({
  data: array(JsonValueSchema).readonly().describe('JSON values ordered from bottom to top.'),
  items: never().optional(),
  skeleton: never().optional(),
  dataExpand: DataExpandSchema,
});

/** 栈的骨架占位输入分支 */
const StackSkeletonInputSchema = StackBaseSchema.extend({
  skeleton: LinearCellSkeletonSchema,
  items: never().optional(),
  data: never().optional(),
  dataExpand: never().optional(),
});

/**
 * 校验栈（Stack）组件的完整声明输入，按栈底到栈顶顺序接收显式单元格（`items`）、JSON 数据（`data`）或骨架占位（`skeleton`）三种互斥数据源，最后一项位于开放的栈顶端
 * @description 校验显式单元格的 `id` 在同一栈内不重复
 */
export const StackSchema: ZodUnion<
  readonly [typeof StackItemsSchema, typeof StackDataSchema, typeof StackSkeletonInputSchema]
> = union([StackItemsSchema, StackDataSchema, StackSkeletonInputSchema])
  .superRefine(refineLinearCellIds)
  .describe(
    'The last cell is at the open end. Set arrow to a boolean for both operations together. The border switch is independent of the arrows.',
  );

/** 栈的堆叠方向、操作箭头侧向与单元格间距的声明配置 */
export type IRStackLayout = input<typeof StackLayoutSchema>;

/** 栈的三边开放边框路径外观配置 */
export type IRStackBorder = input<typeof OpenBorderSchema>;

/** 栈不含真实数据时的骨架占位配置，可按数量生成空白格或按文本生成符号格 */
export type IRStackSkeleton = input<typeof LinearCellSkeletonSchema>;

/** 栈（Stack）组件的声明式输入类型，单元格按栈底到栈顶顺序排列（最后一项位于开放端），支持 `items`、`data`、`skeleton` 三种互斥数据源并继承容器作用域属性 */
export type IRStack = Omit<
  input<typeof StackSchema>,
  keyof IRScopeProperties | 'items' | 'data' | 'skeleton' | 'dataExpand'
> &
  IRScopeProperties &
  (
    | {
        /** 显式声明的单元格数组，按栈底到栈顶排列，最后一项为栈顶 */
        items: Array<string | IRCell>;
        data?: never;
        skeleton?: never;
        dataExpand?: never;
      }
    | {
        /** 按栈底到栈顶排列的 JSON 数据数组，嵌套结构按 `dataExpand` 决定是否展开 */
        data: NonNullable<input<typeof StackSchema>['data']>;
        items?: never;
        skeleton?: never;
        /**
         * 控制单元格内嵌套 JSON 对象与数组的展开方式，为 `true` 时展开全部非空嵌套结构，为 `false` 时保持文本形式，也可传数组仅展开指定类型
         * @default true
         */
        dataExpand?: input<typeof StackSchema>['dataExpand'];
      }
    | {
        /** 不含真实数据的栈骨架配置，用于生成空白格或符号占位格 */
        skeleton: IRStackSkeleton;
        items?: never;
        data?: never;
        dataExpand?: never;
      }
  );
