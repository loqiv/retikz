import type { DataRecord } from '../_shared';
import type { FieldMeasurementType } from './constants';
import type { IRDataFieldDefinition } from './schema';

/** 逻辑字段名到字段测量类型的运行时映射，由数据模型、自动推断与解析器合并得到 */
export type FieldMeasurementTypeMap = Map<string, FieldMeasurementType>;

/**
 * 逻辑字段名到原始数据路径的映射，未声明的字段默认沿用逻辑字段名
 * @example
 * ```ts
 * import type { FieldSourcePathMap } from '@retikz/data';
 *
 * // 原始行：{ customer: { city: '杭州' }, total: 120 }
 * const fieldMap: FieldSourcePathMap = { city: 'customer.city', sales: 'total' };
 * ```
 */
export type FieldSourcePathMap = Record<string, string>;

/** 运行时字段规范值，是 `coerceValue` 与自定义 `parse` 的输出值域（不含 `boolean` 与 `null`） */
export type CanonicalFieldValue = string | number | undefined;

/**
 * 单个字段的运行时解析覆盖配置
 * @description `type` 用于覆盖最终字段类型；`parse` 用于替代内置值转换，返回 `undefined` 表示该值无效
 */
export type FieldResolution = {
  /** 覆盖最终字段测量类型；省略时沿用模型声明或自动推断结果 */
  type?: FieldMeasurementType;
  /** 替代内置值转换，把原始值解析为规范值；返回 `undefined` 表示跳过该值 */
  parse?: (raw: unknown) => CanonicalFieldValue;
};

/**
 * 按字段名动态覆盖类型与值解析逻辑的运行时回调
 * @description 返回 `undefined` 时保留已有的模型声明、格式定义或自动推断结果
 * @param field 当前逻辑字段名
 * @param context 数据集名称、映射后的物理路径及模型中显式声明的类型
 * @returns 该字段的解析覆盖，或 `undefined` 表示不覆盖；若提供 `parse`，必须同时返回 `type` 或已在模型中显式声明 `type`
 */
export type FieldResolver = (
  field: string,
  context: { dataReference: string; physicalPath: string; declaredType?: FieldMeasurementType },
) => FieldResolution | undefined;

/** 按字段分支投影，保留测量类型与分类顺序的关联 */
type DataTransformField<TField extends IRDataFieldDefinition> = TField extends IRDataFieldDefinition
  ? Pick<TField, 'name' | 'type' | 'order'>
  : never;

/** 当前数据处理阶段的逻辑字段列表，描述字段名、类型与分类顺序，不包含具体行数据 */
export type FieldModel = Array<DataTransformField<IRDataFieldDefinition>>;

/** 某个数据处理阶段的数据行集合及其对应的字段模型 */
export type DataView = Readonly<{
  /** 当前阶段输出的数据行 */
  rows: Array<DataRecord>;
  /** 与 `rows` 对应的字段模型；类型尚未确定的字段也会保留，分类顺序随阶段延续 */
  model: FieldModel;
}>;

/** 单个变换输出字段的运行时类型描述 */
export type DataTransformOutputDescriptor = Readonly<{
  /** 产出的逻辑字段名 */
  field: string;
  /** 固定测量类型，或声明继承当前视图中另一个已有字段的类型 */
  type?:
    | FieldMeasurementType
    | Readonly<{
        /** 继承其测量类型的已有输入字段名 */
        from: string;
      }>;
}>;
