import type { AnyDataTransformDefinition, DataTransformContext, IRDataTransformDeclaration } from '@retikz/data';
import { collectDataTransformFields, resolveDataTransformRegistry } from '@retikz/data';

import type { AnyMarkDefinition } from '../providers';
import { createFieldCollector, MARK_REGISTRY } from '../providers';
import { collectMarkFields } from '../resolve/mark';
import type { IRPlot, IRPlotMark } from '../schemas';

const markTransformOf = (mark: IRPlotMark): Array<IRDataTransformDeclaration> | undefined => mark.transforms;

/**
 * 按执行顺序收集 transform 管线依赖的外部字段，并返回管线结束后的派生字段集合
 * @description 同一步先读取输入再登记输出，因此 `field === as` 的原位覆盖仍保留源字段；后续步骤读取既有派生字段则不会误入 data.model
 */
const collectTransformPipelineFields = (
  transforms: ReadonlyArray<IRDataTransformDeclaration>,
  initialDerived: ReadonlySet<string>,
  sourceFields: Set<string>,
  dataTransformRegistry: ReadonlyMap<string, AnyDataTransformDefinition>,
  transformContext?: DataTransformContext,
): Set<string> => {
  const derived = new Set(initialDerived);

  for (const { operation: transform } of transforms) {
    const { inputFields, derivedOutputs } = collectDataTransformFields(
      transform,
      dataTransformRegistry,
      transformContext,
    );

    for (const input of inputFields) {
      if (!derived.has(input)) sourceFields.add(input);
    }

    for (const output of derivedOutputs) derived.add(output);
  }

  return derived;
};

/** 收集 plot spec 引用的外部源字段；派生字段会被排除，不参与 data.model strict 校验 */
export const collectSourceFields = (
  spec: IRPlot,
  dataTransformRegistry: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  markRegistry: Readonly<Record<IRPlotMark['type'], AnyMarkDefinition>> = MARK_REGISTRY,
  transformContext?: DataTransformContext,
): Set<string> => {
  const fields = new Set<string>();
  const plotDerived = collectTransformPipelineFields(
    spec.transform ?? [],
    new Set(),
    fields,
    dataTransformRegistry,
    transformContext,
  );

  for (const mark of spec.marks) {
    const markDerived = collectTransformPipelineFields(
      markTransformOf(mark) ?? [],
      plotDerived,
      fields,
      dataTransformRegistry,
      transformContext,
    );
    const markFields = new Set<string>();
    collectMarkFields(mark, createFieldCollector(markFields), { registry: markRegistry });

    for (const field of markFields) {
      if (!markDerived.has(field)) fields.add(field);
    }
  }

  return fields;
};
