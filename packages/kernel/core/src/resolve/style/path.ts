import { mergeDefinedProperties } from '@retikz/foundation';

import type { IRPathBase, IRPathStyle } from '../../schemas';
import { mergePathArrows, mergePathMarks } from './arrow';
import { mergePathLabel } from './label';
import { mergeGraphicStyle } from './merge';
import type { MergedScopeDefaults } from './types';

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
    mergedPath.children = path.children.map(step =>
      'label' in step && step.label !== undefined
        ? { ...step, label: mergePathLabel(step.label, labelDefault, masterColor) }
        : step,
    );
  }

  if (path.label !== undefined) {
    mergedPath.label = Array.isArray(path.label)
      ? path.label.map(item => mergePathLabel(item, labelDefault, masterColor))
      : mergePathLabel(path.label, labelDefault, masterColor);
  }

  return mergedPath;
};
