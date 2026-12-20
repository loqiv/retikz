import type { ValueOf } from '@retikz/foundation';
import { array, boolean, enum as zodEnum, union } from 'zod';

/** 在解析嵌套 JSON 数据时支持递归展开的集合组件类型 */
export const DataExpandComponent = {
  /** 将非空 JSON 对象递归展开为映射组件 */
  Map: 'map',
  /** 将非空 JSON 数组递归展开为数组组件 */
  Array: 'array',
} as const;

/** 在解析嵌套 JSON 数据时支持递归展开的集合组件类型取值联合 */
export type DataExpandComponent = ValueOf<typeof DataExpandComponent>;

/**
 * 校验嵌套 JSON 数据的递归展开策略：`true` 展开全部非空数组与对象，`false` 保留序列化文本，数组则仅展开指定集合类型
 * @default true
 */
export const DataExpandSchema = union([boolean(), array(zodEnum(DataExpandComponent))])
  .default(true)
  .describe('Expand nested nonempty JSON structures: true for all, false for text, or selected map/array components.');

/** 共享集合在省略数据展开策略时采用的默认值 */
export const DEFAULT_DATA_EXPAND = DataExpandSchema.parse(undefined);
