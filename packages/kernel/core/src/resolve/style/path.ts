import { mergeDefinedProperties } from '@retikz/foundation';

import type { IRPathBase, IRPathStyle } from '../../schemas';
import { mergePathArrows, mergePathMarks } from './arrow';
import { mergePathLabel } from './label';
import { mergeGraphicStyle } from './merge';
import type { MergedStyleDefaults } from './types';

/** 合并路径几何与外观默认值，并为已有标签、端点箭头和沿线标记分别补齐独立默认通道 */
export const mergePathStyle = (path: IRPathBase, scopeDefaults: MergedStyleDefaults): IRPathBase => {
  const defaults = scopeDefaults.path;
  const style =
    path.style === undefined
      ? (defaults?.style ?? {})
      : defaults?.style === undefined
        ? path.style
        : mergeGraphicStyle<IRPathStyle>(defaults.style, path.style);
  const masterColor = style.color;
  const base =
    defaults?.geometry === undefined || Object.keys(defaults.geometry).length === 0
      ? path
      : mergeDefinedProperties([defaults.geometry, path]);
  const mergedPath: IRPathBase = {
    ...base,
    type: path.type,
    style,
  };

  const labelDefault = scopeDefaults.path?.label ?? {};
  mergedPath.marks = mergePathMarks(path.marks, scopeDefaults);
  mergedPath.arrow = mergePathArrows(path.arrow, scopeDefaults);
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
