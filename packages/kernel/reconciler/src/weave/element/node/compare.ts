import type { CanonicalNode, CanonicalNodeLayout, CanonicalNodeStyle } from '@retikz/core';
import { isObjectPropertiesEqual, isJsonStructurallyEqual } from '@retikz/foundation';

import { isPaintResolutionEqual, isTextBlockEqual } from '../../shared';

/** 布局由 resolve 重建；数值边距浅比较，嵌套位置表达式保留领域值比较 */
const isNodeLayoutEqual = (previous: CanonicalNodeLayout, current: CanonicalNodeLayout, position = true): boolean =>
  previous === current ||
  (previous.rotate === current.rotate &&
    previous.width === current.width &&
    isObjectPropertiesEqual(previous.padding, current.padding) &&
    isObjectPropertiesEqual(previous.margin, current.margin) &&
    isObjectPropertiesEqual(previous.minimumSize, current.minimumSize) &&
    (!position || isJsonStructurallyEqual(previous.position, current.position)));

/** 绘制默认值在 resolve 中展开；只对 paint 资源使用能力绑定比较 */
const isNodeStyleEqual = (previous: CanonicalNodeStyle, current: CanonicalNodeStyle): boolean => {
  if (isObjectPropertiesEqual(previous, current)) return true;
  return (
    (Object.keys(previous) as Array<keyof CanonicalNodeStyle>).every(key =>
      key === 'fill' || key === 'stroke'
        ? isPaintResolutionEqual(previous[key], current[key])
        : isObjectPropertiesEqual(previous[key], current[key]),
    ) && Object.keys(previous).length === Object.keys(current).length
  );
};

/** 比较正文与形状测量条件；位置不参与测量，旋转和边距仍可能改变 allocation 宽度 */
export const isNodeMeasurementInputEqual = (previous: CanonicalNode, current: CanonicalNode): boolean =>
  previous === current ||
  (previous.shape.definition === current.shape.definition &&
    // 扩展 schema 可产生嵌套参数；只在这一不透明参数边界保留值比较
    isJsonStructurallyEqual(previous.shape.params, current.shape.params) &&
    isNodeLayoutEqual(previous.layout, current.layout, false) &&
    isTextBlockEqual(previous.text, current.text));

/** 比较节点属性；文本、位置、扩展参数和标签分别按其领域语义比较 */
export const isCanonicalNodeEqual = (previous: CanonicalNode, current: CanonicalNode): boolean =>
  isObjectPropertiesEqual(previous, current) ||
  (previous.shape.definition === current.shape.definition &&
    previous.boundary.definition === current.boundary.definition &&
    previous.boundary.isShape === current.boundary.isShape &&
    isJsonStructurallyEqual(previous.shape.params, current.shape.params) &&
    isJsonStructurallyEqual(previous.boundary.params, current.boundary.params) &&
    isNodeLayoutEqual(previous.layout, current.layout) &&
    isNodeStyleEqual(previous.style, current.style) &&
    isTextBlockEqual(previous.text, current.text) &&
    // 标签包含位置与 pin paint；独立于正文测量，不能仅凭作者 text 引用复用
    isJsonStructurallyEqual(previous.labels, current.labels) &&
    isObjectPropertiesEqual(previous.animations, current.animations) &&
    previous.id === current.id &&
    previous.zIndex === current.zIndex &&
    isObjectPropertiesEqual(previous.aliasIds, current.aliasIds) &&
    isObjectPropertiesEqual(previous.meta, current.meta));

/** 只比较影响节点正文测量与放置的输入，颜色和透明度不触发布局 */
export const isNodeLayoutInputEqual = (previous: CanonicalNode, current: CanonicalNode): boolean => {
  if (previous === current) return true;
  // 标签是独立阶段；本比较只决定主体布局是否仍有效，id / aliasIds 参与锚点自引用检查
  return (
    previous.id === current.id &&
    isObjectPropertiesEqual(previous.aliasIds, current.aliasIds) &&
    previous.shape.definition === current.shape.definition &&
    previous.boundary.definition === current.boundary.definition &&
    isJsonStructurallyEqual(previous.shape.params, current.shape.params) &&
    isJsonStructurallyEqual(previous.boundary.params, current.boundary.params) &&
    isNodeLayoutEqual(previous.layout, current.layout) &&
    isTextBlockEqual(previous.text, current.text, false)
  );
};

/** 在候选状态中保留已确认等价的子产物；Core 不持有历史，也不修改旧 canon */
export const retainCanonicalNode = (
  previous: CanonicalNode | null | undefined,
  current: CanonicalNode,
): CanonicalNode => {
  if (previous == null || previous === current) return current;
  return {
    ...current,
    text: isTextBlockEqual(previous.text, current.text) ? previous.text : current.text,
    layout: isNodeLayoutEqual(previous.layout, current.layout) ? previous.layout : current.layout,
    style: isNodeStyleEqual(previous.style, current.style) ? previous.style : current.style,
    shape:
      previous.shape.definition === current.shape.definition &&
      isJsonStructurallyEqual(previous.shape.params, current.shape.params)
        ? previous.shape
        : current.shape,
    boundary:
      previous.boundary.definition === current.boundary.definition &&
      previous.boundary.isShape === current.boundary.isShape &&
      isJsonStructurallyEqual(previous.boundary.params, current.boundary.params)
        ? previous.boundary
        : current.boundary,
    labels: isJsonStructurallyEqual(previous.labels, current.labels) ? previous.labels : current.labels,
    animations: isObjectPropertiesEqual(previous.animations, current.animations)
      ? previous.animations
      : current.animations,
    aliasIds: isObjectPropertiesEqual(previous.aliasIds, current.aliasIds) ? previous.aliasIds : current.aliasIds,
    meta: isObjectPropertiesEqual(previous.meta, current.meta) ? previous.meta : current.meta,
  };
};
