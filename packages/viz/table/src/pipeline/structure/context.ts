import type { FieldMeasurementTypeMap, ExternalDatasets, IRDataReference, IRDataScalarValue } from '@retikz/data';
import { createDataView, resolveFieldPath, resolveFieldTypes, ScalarValueSchema } from '@retikz/data';

import type { PreparedTableData, TableStructureContext } from '../../contract';
import { RetikzTableError } from '../../error';

/**
 * 构造供表格结构定义读取的只读数据访问上下文，仅通过受控方法暴露标量字段与测量类型
 * @param data 表格根绑定的外部数据引用；无数据时返回空上下文
 * @param datasets 按数据集引用名索引的外部行数据集
 * @param preparedData 可选的已完成预处理的数据结果
 * @returns 已冻结的只读表格结构数据上下文
 * @throws {RetikzTableError} 当未提供预处理结果且外部数据集中缺少目标引用时抛出
 */
export const createTableStructureContext = (
  data: IRDataReference | undefined,
  datasets: ExternalDatasets,
  preparedData?: PreparedTableData,
): TableStructureContext => {
  if (data === undefined) {
    return {
      resolveFieldTypes: () => new Map(),
      resolveField: () => undefined,
    };
  }

  if (preparedData === undefined && !Object.hasOwn(datasets, data.reference)) {
    throw new RetikzTableError(`dataset "${data.reference}" not found in provided datasets`);
  }

  const rows = preparedData?.rows ?? datasets[data.reference];
  const sourceIndices = rows.map((_, index) => index);
  const hasOpenFields = preparedData?.sourceFieldLookup === 'infer';
  const model = hasOpenFields ? data.model : (preparedData?.model ?? data.model);
  const preparedView =
    preparedData === undefined || hasOpenFields ? undefined : createDataView(preparedData.rows, preparedData.model);

  const resolveScalarField = (sourceIndex: number, field: string): IRDataScalarValue | undefined => {
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= rows.length) {
      throw new RetikzTableError(`sourceIndex ${sourceIndex} is outside dataset "${data.reference}"`);
    }

    const value = resolveFieldPath(rows[sourceIndex], field);
    if (value === undefined) return undefined;
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    ) {
      return value;
    }

    const scalar = ScalarValueSchema.safeParse(value);
    if (!scalar.success) {
      throw new RetikzTableError(`field "${field}" at sourceIndex ${sourceIndex} must resolve to a JSON scalar value`, {
        cause: scalar.error,
      });
    }

    return scalar.data;
  };

  return {
    data: {
      reference: data.reference,
      ...(model === undefined ? {} : { model }),
      sourceIndices,
    },
    resolveFieldTypes: (sourceFields: ReadonlySet<string>) => {
      if (preparedView === undefined) return resolveFieldTypes(data.model, rows, new Set(sourceFields));

      const declared = new Set(preparedView.model.map(field => field.name));

      for (const field of sourceFields)
        if (!declared.has(field)) throw new RetikzTableError(`unknown field "${field}" in prepared Table data model`);
      const types: FieldMeasurementTypeMap = new Map();

      for (const field of preparedView.model) {
        if (sourceFields.has(field.name) && field.type !== undefined) types.set(field.name, field.type);
      }

      return types;
    },
    resolveField: resolveScalarField,
  };
};
