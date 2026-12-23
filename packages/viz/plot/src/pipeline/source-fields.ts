import type { AnyDataTransformDefinition, DataOperatorRegistries, IRDataTransformDeclaration } from '@retikz/data';
import { collectDataTransformFields, resolveDataTransformRegistry } from '@retikz/data';

import type { AnyMarkDefinition } from '../providers';
import { createFieldCollector, MARK_REGISTRY } from '../providers';
import { collectMarkFields } from '../resolve/mark';
import { facetDimensionsOf } from '../resolve/view';
import type { IRPlot, IRPlotMark } from '../schemas';
import { CoordinateArrangementKind } from '../schemas';

/** 单趟遍历 Plot 变换与图元后产出的外部源字段集合 */
export type PlotSourceFieldSets = Readonly<{
  /** Plot 引用的全部外部源字段（含变换输入、分面分区字段与非编码属性） */
  sourceFields: Set<string>;
  /** 仅由图元 `encodings` 直接引用的外部源字段（排除变换派生与非编码属性） */
  encodingSourceFields: Set<string>;
  /** 仅由分面分区引用、未被变换或图元消费的外部源字段 */
  facetOnlyFields: Set<string>;
}>;

const markTransformOf = (mark: IRPlotMark): Array<IRDataTransformDeclaration> | undefined => mark.transforms;

/** 按执行顺序收集 transform 管线依赖的外部字段并返回派生字段集合；同一步先读输入再登记输出，确保原位覆盖保留源字段 */
const collectTransformPipelineFields = (
  transforms: ReadonlyArray<IRDataTransformDeclaration>,
  initialDerived: ReadonlySet<string>,
  sourceFields: Set<string>,
  dataTransformRegistry: ReadonlyMap<string, AnyDataTransformDefinition>,
  registries?: DataOperatorRegistries,
): Set<string> => {
  const derived = new Set(initialDerived);

  for (const { operation: transform } of transforms) {
    const { inputFields, derivedOutputs } = collectDataTransformFields(transform, dataTransformRegistry, {
      registries,
    });

    for (const input of inputFields) {
      if (!derived.has(input)) sourceFields.add(input);
    }

    for (const output of derivedOutputs) derived.add(output);
  }

  return derived;
};

/** 仅收集单个图元 `encodings` 声明中引用的字段（排除 `anchorId` 等非编码字段） */
export const collectMarkEncodingFields = (
  mark: IRPlotMark,
  markRegistry: Readonly<Record<IRPlotMark['type'], AnyMarkDefinition>> = MARK_REGISTRY,
): Set<string> => {
  const fields = new Set<string>();
  const encodingOnlyMark: IRPlotMark = mark.anchorId === undefined ? mark : { ...mark, anchorId: undefined };
  collectMarkFields(encodingOnlyMark, createFieldCollector(fields), { registry: markRegistry });
  return fields;
};

/** 单趟收集 plot spec 的全部外部源字段与编码外部源字段，避免重复遍历变换链与图元声明 */
export const collectSourceFieldSets = (
  spec: IRPlot,
  dataTransformRegistry: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  markRegistry: Readonly<Record<IRPlotMark['type'], AnyMarkDefinition>> = MARK_REGISTRY,
  registries?: DataOperatorRegistries,
): PlotSourceFieldSets => {
  const sourceFields = new Set<string>();
  const encodingSourceFields = new Set<string>();
  const facetFields = new Set<string>();
  const plotDerived = collectTransformPipelineFields(
    spec.transform ?? [],
    new Set(),
    sourceFields,
    dataTransformRegistry,
    registries,
  );

  for (const arrangement of spec.view?.arrangements ?? []) {
    if (arrangement.kind !== CoordinateArrangementKind.Facet) continue;
    for (const dimension of [...facetDimensionsOf(arrangement.row), ...facetDimensionsOf(arrangement.column)]) {
      if (!plotDerived.has(dimension.field)) facetFields.add(dimension.field);
    }
  }

  for (const mark of spec.marks) {
    const markDerived = collectTransformPipelineFields(
      markTransformOf(mark) ?? [],
      plotDerived,
      sourceFields,
      dataTransformRegistry,
      registries,
    );
    const encodingFields = collectMarkEncodingFields(mark, markRegistry);
    for (const field of encodingFields) {
      if (!markDerived.has(field)) {
        sourceFields.add(field);
        encodingSourceFields.add(field);
      }
    }
    if (mark.anchorId !== undefined) {
      const allMarkFields = new Set<string>();
      collectMarkFields(mark, createFieldCollector(allMarkFields), { registry: markRegistry });
      for (const field of allMarkFields) {
        if (!markDerived.has(field)) sourceFields.add(field);
      }
    }
  }

  const facetOnlyFields = new Set<string>();
  for (const field of facetFields) {
    if (!sourceFields.has(field)) {
      sourceFields.add(field);
      facetOnlyFields.add(field);
    }
  }

  return { sourceFields, encodingSourceFields, facetOnlyFields };
};

/** 收集 plot spec 引用的外部源字段；派生字段会被排除，不参与 data.model strict 校验 */
export const collectSourceFields = (
  spec: IRPlot,
  dataTransformRegistry: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  markRegistry: Readonly<Record<IRPlotMark['type'], AnyMarkDefinition>> = MARK_REGISTRY,
  registries?: DataOperatorRegistries,
): Set<string> => collectSourceFieldSets(spec, dataTransformRegistry, markRegistry, registries).sourceFields;
