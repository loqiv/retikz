import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import { FieldMeasurementType } from './constants';
import type { FieldModel, DataView } from './contract';
import { prepareFieldReader } from './field';

/** ⚡从已归一化数据行中快速判断单个字段是纯连续数值还是纯分类字符串；一旦混入多种类型或非法值立即返回 `undefined` */
const observeFieldType = (rows: Array<DataRecord>, name: string) => {
  const read = prepareFieldReader(name);
  let type: typeof FieldMeasurementType.Categorical | typeof FieldMeasurementType.Continuous | undefined;
  for (const row of rows) {
    const value = read(row);
    // 规范值域不含 `null`；若原始行中出现 `null`，停止推断以保持字段未定类型，避免后续规范值域校验误拒
    if (value === undefined || Number.isNaN(value)) continue;
    switch (typeof value) {
      case 'string':
        if (type === FieldMeasurementType.Continuous) return undefined;
        type = FieldMeasurementType.Categorical;
        break;
      case 'number':
        if (type === FieldMeasurementType.Categorical || !Number.isFinite(value)) return undefined;
        type = FieldMeasurementType.Continuous;
        break;
      default:
        return undefined;
    }
  }
  return type;
};

/**
 * 由规范数据行和逻辑字段声明创建 `DataView`
 * @description 模型中省略 `type` 的字段会从 `rows` 中的规范值自动推断连续或分类类型；未列入 `model` 的行属性不会被自动提升为逻辑字段
 * @param rows 已归一化的数据行数组
 * @param model 逻辑字段列表，可省略字段类型待自动观察
 * @returns 包含行引用与完整字段模型的只读视图
 * @throws {RetikzDataError} 某字段声明了分类 `order`，但最终解析为连续或时间类型
 */
export const createDataView = (
  rows: Array<DataRecord>,
  model: Array<Pick<FieldModel[number], 'name' | 'type' | 'order'>>,
): DataView => ({
  rows,
  model: model.map(field => {
    const type = field.type ?? observeFieldType(rows, field.name);

    if (field.order !== undefined && type !== undefined && type !== FieldMeasurementType.Categorical) {
      throw new RetikzDataError(
        `data: field "${field.name}" has order but resolves to ${type}; order only applies to categorical fields`,
      );
    }

    return type === FieldMeasurementType.Continuous || type === FieldMeasurementType.Temporal
      ? { name: field.name, type }
      : { ...field, type };
  }),
});
