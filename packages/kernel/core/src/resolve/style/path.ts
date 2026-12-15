import { mergeDefinedProperties } from '@retikz/foundation';

import type { IRPathLabelDefault, IRPathLabel, IRPathBase, IRPathStyle, IRStep } from '../../schemas';
import { mergePathArrows, mergePathMarks } from './arrow';
import { mergePathLabel } from './label';
import { mergeGraphicStyle } from './merge';
import type { MergedScopeDefaults } from './types';

/** 为每个步骤已有的标签合入默认配置 */
const mergeStepLabels = (
  children: ReadonlyArray<IRStep>,
  labelDefault: IRPathLabelDefault,
  masterColor: string | undefined,
): Array<IRStep> =>
  children.map(step => {
    if ('label' in step && step.label !== undefined) {
      return { ...step, label: mergePathLabel(step.label, labelDefault, masterColor) };
    }

    return step;
  });

/** 为单个或多个路径标签合入默认配置，保留输入的单值或数组形式 */
const mergePathLabelField = (
  label: IRPathLabel | Array<IRPathLabel> | undefined,
  labelDefault: IRPathLabelDefault,
  masterColor: string | undefined,
): IRPathLabel | Array<IRPathLabel> | undefined => {
  if (label === undefined) return undefined;
  if (Array.isArray(label)) {
    return label.map(item => mergePathLabel(item, labelDefault, masterColor));
  }

  return mergePathLabel(label, labelDefault, masterColor);
};

/** 合并路径几何与外观默认值，并为已有标签、箭头和沿线标记补齐配置 */
export const mergePathStyle = (path: IRPathBase, scopeDefaults: MergedScopeDefaults): IRPathBase => {
  const defaults = scopeDefaults.path;
  const style = mergeGraphicStyle<IRPathStyle>(defaults?.style, path.style);
  const masterColor = style.color;
  const mergedPath: IRPathBase = {
    ...mergeDefinedProperties([defaults?.geometry, path]),
    type: path.type,
    style,
  };

  const labelDefault = scopeDefaults.path?.label ?? {};
  mergedPath.marks = mergePathMarks(path.marks, scopeDefaults, masterColor);
  mergedPath.arrow = mergePathArrows(path.arrow, scopeDefaults, masterColor);
  if (path.children !== undefined) {
    mergedPath.children = mergeStepLabels(path.children, labelDefault, masterColor);
  }

  const label = mergePathLabelField(path.label, labelDefault, masterColor);
  if (label !== undefined) mergedPath.label = label;

  return mergedPath;
};
