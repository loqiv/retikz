import type { CanonicalScope, CanonicalScopeInheritance, CanonicalScopeTransform } from '@retikz/core';
import { isObjectPropertiesEqual, isJsonStructurallyEqual } from '@retikz/foundation';

import { isReferenceGeometryEqual } from '../../../execute';
import type { WeaveScopeCompileContext } from '../../shared';

/** 继承来自父级和局部默认合并；只比较默认通道及主题字段，不深扫整个继承树 */
export const isInheritanceEqual = (
  previous: CanonicalScopeInheritance | undefined,
  current: CanonicalScopeInheritance | undefined,
): boolean => {
  if (previous === current) return true;
  if (previous === undefined || current === undefined) return false;
  return (
    isObjectPropertiesEqual(previous, current) ||
    (isObjectPropertiesEqual(previous.defaults, current.defaults) &&
      (previous.theme === current.theme ||
        (previous.theme.name === current.theme.name &&
          previous.theme.mode === current.theme.mode &&
          isJsonStructurallyEqual(previous.theme.tokens, current.theme.tokens))))
  );
};

/** 变换内可能含嵌套目标表达式；域内值比较用于消除显式默认值与省略值的差异 */
const isTransformEqual = (previous: CanonicalScopeTransform, current: CanonicalScopeTransform): boolean =>
  isObjectPropertiesEqual(previous, current) ||
  (isJsonStructurallyEqual(previous.position, current.position) &&
    isJsonStructurallyEqual(previous.transforms, current.transforms));

/** 裁剪绑定与声明共同决定资源 */
export const isScopeClipEqual = (previous: CanonicalScope, current: CanonicalScope): boolean =>
  previous.clip?.definition === current.clip?.definition &&
  isJsonStructurallyEqual(previous.clip?.spec, current.clip?.spec) &&
  isJsonStructurallyEqual(previous.clip?.params, current.clip?.params);

/** 只比较 Scope 自身编译属性；继承配置由子项消费，子几何在编译上下文中核对 */
export const isScopeCompilePropertiesEqual = (previous: CanonicalScope, current: CanonicalScope): boolean =>
  previous === current ||
  (previous.envelope.shape.definition === current.envelope.shape.definition &&
    isJsonStructurallyEqual(previous.envelope.shape.params, current.envelope.shape.params) &&
    previous.envelope.kind === current.envelope.kind &&
    previous.localNamespace === current.localNamespace &&
    isTransformEqual(previous.transform, current.transform) &&
    isObjectPropertiesEqual(previous.style, current.style) &&
    isObjectPropertiesEqual(previous.animations, current.animations) &&
    isScopeClipEqual(previous, current));

/** 最终放置依赖本轮准备与子几何，不读取裁剪外壳 */
export const isScopeLayoutInputsEqual = (
  previous: WeaveScopeCompileContext,
  current: WeaveScopeCompileContext,
): boolean =>
  previous.childCount === current.childCount &&
  isJsonStructurallyEqual(previous.preparation.positionTarget, current.preparation.positionTarget) &&
  isJsonStructurallyEqual(previous.preparation.preliminaryTransforms, current.preparation.preliminaryTransforms) &&
  isJsonStructurallyEqual(previous.scopeChain, current.scopeChain) &&
  (previous.layouts === current.layouts ||
    (previous.layouts.length === current.layouts.length &&
      previous.layouts.every((layout, index) => isReferenceGeometryEqual(layout, current.layouts[index], 'boundary'))));

/** 批内 preparation 与数组外壳可重建；按点、数值变换链和实际子几何比较 */
export const isScopeCompileInputsEqual = (
  previous: WeaveScopeCompileContext,
  current: WeaveScopeCompileContext,
): boolean =>
  previous === current ||
  (isScopeLayoutInputsEqual(previous, current) &&
    isJsonStructurallyEqual(previous.preResolvedClipPath, current.preResolvedClipPath));

/** 仅保留不可变领域值，clip.resolve 保持本轮上下文，不复用旧闭包 */
export const retainCanonicalScope = (
  previous: CanonicalScope | null | undefined,
  current: CanonicalScope,
): CanonicalScope => {
  if (previous == null || previous === current) return current;
  return {
    ...current,
    inheritance: isInheritanceEqual(previous.inheritance, current.inheritance)
      ? previous.inheritance
      : current.inheritance,
    transform: isTransformEqual(previous.transform, current.transform) ? previous.transform : current.transform,
    style: isObjectPropertiesEqual(previous.style, current.style) ? previous.style : current.style,
    animations: isObjectPropertiesEqual(previous.animations, current.animations)
      ? previous.animations
      : current.animations,
    envelope:
      previous.envelope.kind === current.envelope.kind &&
      previous.envelope.shape.definition === current.envelope.shape.definition &&
      isJsonStructurallyEqual(previous.envelope.shape.params, current.envelope.shape.params)
        ? previous.envelope
        : current.envelope,
  };
};
