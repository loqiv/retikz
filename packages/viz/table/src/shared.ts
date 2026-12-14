import type { ValueOf } from '@retikz/foundation';

/** 默认固定列宽 */
export const DEFAULT_TABLE_COLUMN_WIDTH = 120;

/** 默认表体行高 */
export const DEFAULT_TABLE_ROW_HEIGHT = 32;

/** 默认行列间距 */
export const DEFAULT_TABLE_TRACK_GAP = 0;

/** 单元格内容来源枚举 */
export const TableCellSourceKind = {
  /** 来自手工表格结构的显式单元格 */
  Manual: 'manual',
  /** 来自外部数据字段 */
  Field: 'field',
  /** 由结构定义自动生成 */
  Generated: 'generated',
} as const;

/** 单元格内容来源类型 */
export type TableCellSourceKind = ValueOf<typeof TableCellSourceKind>;

/**
 * 将对象与数组类型递归映射为只读结构
 * @template T 需要递归转为只读的输入类型
 */
export type DeepReadonly<T> = T extends string | number | boolean | bigint | symbol | null | undefined
  ? T
  : T extends ReadonlyArray<infer TValue>
    ? ReadonlyArray<DeepReadonly<TValue>>
    : T extends object
      ? { readonly [TKey in keyof T]: DeepReadonly<T[TKey]> }
      : T;

/** 判断稀疏默认值是否声明了字段；显式清除值也属于声明 */
export const hasDefaultFields = (value: object): boolean => Object.keys(value).length > 0;

/** 指明空配置所属的表格默认值区域 */
export const missingDefaultFields = (label: string): string => `${label} must contain at least one field.`;
