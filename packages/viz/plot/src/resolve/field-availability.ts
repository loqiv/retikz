import type { DataRecord, FieldModel, FieldSourcePathMap } from '@retikz/data';
import { physicalFieldPathOf, prepareFieldPresenceChecker } from '@retikz/data';

import { RetikzPlotError } from '../error';

/** 校验原始行数据中所有图元 `encodings` 直接引用的源字段是否存在 */
export const assertSourceEncodingFieldsAvailable = ({
  reference,
  rows,
  encodingSourceFields,
  declaredModelFields,
  parsers,
  resolvedFields,
  fieldMap,
}: {
  reference: string;
  rows: ReadonlyArray<DataRecord>;
  encodingSourceFields: ReadonlySet<string>;
  declaredModelFields: ReadonlySet<string>;
  parsers: ReadonlyMap<string, unknown>;
  resolvedFields: ReadonlySet<string>;
  fieldMap?: FieldSourcePathMap;
}): void => {
  if (rows.length === 0) return;

  for (const field of encodingSourceFields) {
    if (declaredModelFields.has(field) || parsers.has(field) || resolvedFields.has(field)) continue;
    const hasField = prepareFieldPresenceChecker(physicalFieldPathOf(field, fieldMap));
    if (!rows.some(hasField)) {
      throw new RetikzPlotError(`Plot references source field "${field}" absent from dataset "${reference}"`);
    }
  }
};

/** 统一校验单个图元 `encodings` 依赖的字段在其有效逻辑模型或行证据中可用；空数据集且无显式模型时放行 */
export const assertMarkEncodingFieldsAvailable = ({
  markIndex,
  fields,
  model,
  rows,
  hasTransforms,
  hasExplicitModel,
}: {
  markIndex: number;
  fields: ReadonlySet<string>;
  model: FieldModel;
  rows?: ReadonlyArray<DataRecord>;
  hasTransforms: boolean;
  hasExplicitModel: boolean;
}): void => {
  if (fields.size === 0) return;

  const available = new Set(model.map(field => field.name));
  // 空数据集且未提供显式模型时允许空渲染，不因无法从 0 行观测到字段而误报
  if (rows !== undefined && rows.length === 0 && available.size === 0 && !hasExplicitModel) return;

  // 仅在未经过变换截断／重塑的视图上才允许用行样本补证（避免把变换已移除的源字段误判为可用）
  const canInspectRows = rows !== undefined && rows.length > 0 && !hasTransforms;

  for (const field of fields) {
    if (available.has(field)) continue;
    if (canInspectRows) {
      const hasField = prepareFieldPresenceChecker(field);
      if (rows.some(hasField)) continue;
    }
    throw new RetikzPlotError(`Mark ${markIndex} references field "${field}" absent from its final data model`);
  }
};
