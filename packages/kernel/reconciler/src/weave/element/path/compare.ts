import type {
  CanonicalPath,
  CanonicalPathStep,
  PathResolution,
  CanonicalPathArrow,
  CanonicalPathMark,
  StrokeProviderBindings,
} from '@retikz/core';
import { isObjectPropertiesEqual, isJsonStructurallyEqual } from '@retikz/foundation';

import { isPaintResolutionEqual } from '../../shared';

const PATH_PAINT_KEYS: ReadonlySet<string> = new Set([
  'classes',
  'opacity',
  'color',
  'strokeOpacity',
  'fillOpacity',
  'blendMode',
  'shadow',
  'fillRule',
]);

const PATH_DEEP_COMPARE_KEYS: ReadonlySet<string> = new Set([
  'children',
  'label',
  'marks',
  'arrow',
  'params',
  'kindOptions',
]);

/** 双遍历比较两个固定结构对象的自有键，避免分配临时 Set 与拼接数组 */
const isOwnKeysEqual = (
  left: object,
  right: object,
  compareKey: (key: string, leftValue: unknown, rightValue: unknown) => boolean,
): boolean => {
  for (const key of Object.keys(left)) {
    if (!compareKey(key, Reflect.get(left, key), Reflect.get(right, key))) return false;
  }
  for (const key of Object.keys(right)) {
    if (!Object.hasOwn(left, key) && !compareKey(key, undefined, Reflect.get(right, key))) return false;
  }
  return true;
};

/** 路径 schema 可重建嵌套字段；普通属性浅比较，几何、标签与扩展参数是显式值边界 */
export const isCanonicalPathEqual = (
  previous: CanonicalPath,
  current: CanonicalPath,
  options: { includeMarks?: boolean; includePaint?: boolean } = {},
): boolean => {
  const { includeMarks = true, includePaint = true } = options;
  if (previous === current) return true;
  // 先判定外观；纯换色不为整体命中再深比较整条路径
  if (
    includePaint &&
    (!isPaintResolutionEqual(previous.stroke, current.stroke) || !isPaintResolutionEqual(previous.fill, current.fill))
  )
    return false;
  return isOwnKeysEqual(previous, current, (key, left, right) => {
    if (
      (!includePaint && PATH_PAINT_KEYS.has(key)) ||
      (!includeMarks && key === 'marks') ||
      key === 'fill' ||
      key === 'stroke'
    )
      return true;
    // schema parse 的几何、标签、标记和扩展 params 可深层重建；其余属性不递归
    if (PATH_DEEP_COMPARE_KEYS.has(key)) {
      return isJsonStructurallyEqual(left, right);
    }
    return isObjectPropertiesEqual(left, right);
  });
};

/** 几何步骤不包含标签；直接读取字段，避免为每一步分配投影对象 */
export const isPathStepGeometryEqual = (
  previous: Array<CanonicalPathStep> | undefined,
  current: Array<CanonicalPathStep> | undefined,
): boolean => {
  if (previous === current) return true;
  if (previous === undefined || current === undefined || previous.length !== current.length) return false;
  return previous.every((step, index) => {
    const next = current[index];
    if (step === next) return true;
    return isOwnKeysEqual(step, next, (key, left, right) => key === 'label' || isJsonStructurallyEqual(left, right));
  });
};

/** 标记外观只在 params 与 paint 边界深比较，能力必须保持身份 */
export const isPathMarkContentEqual = (
  previous: CanonicalPathArrow | CanonicalPathMark,
  current: CanonicalPathArrow | CanonicalPathMark,
): boolean => {
  if (previous === current) return true;
  if (previous.definition !== current.definition) return false;
  return isOwnKeysEqual(previous.mark, current.mark, (key, left, right) => {
    if (key === 'fill' || key === 'stroke') {
      return isPaintResolutionEqual(previous.mark[key], current.mark[key]);
    }
    if (key === 'params') return isJsonStructurallyEqual(previous.mark.params, current.mark.params);
    return isObjectPropertiesEqual(left, right);
  });
};

/** 分开比较端点与 mark 槽位；Map 来自 provider 的声明顺序，不拼接数组或构造空 Map */
export const isStrokeBindingsEqual = (
  previous: StrokeProviderBindings | undefined,
  current: StrokeProviderBindings | undefined,
  marks = true,
): boolean => {
  if (previous === current) return true;
  if (previous === undefined || current === undefined) return false;
  const isBindingsEqual = (
    left: ReadonlyMap<unknown, CanonicalPathArrow | CanonicalPathMark>,
    right: ReadonlyMap<unknown, CanonicalPathArrow | CanonicalPathMark>,
  ): boolean => {
    if (left === right) return true;
    if (left.size !== right.size) return false;
    const next = right.values();
    for (const binding of left.values()) {
      const other = next.next().value;
      if (
        other === undefined ||
        !isPathMarkContentEqual(binding, other) ||
        !isObjectPropertiesEqual(binding.geometry, other.geometry, { depth: 2 })
      )
        return false;
    }
    return true;
  };
  return (
    isBindingsEqual(previous.arrowMap, current.arrowMap) &&
    (!marks || isBindingsEqual(previous.markMap, current.markMap))
  );
};

/** 路径能力绑定及当前完整语义的比较 */
export const isPathResolutionEqual = (previous: PathResolution, current: PathResolution): boolean =>
  previous === current ||
  (previous.definition === current.definition &&
    isCanonicalPathEqual(previous.canonicalPath, current.canonicalPath) &&
    isJsonStructurallyEqual(previous.definitionPath, current.definitionPath) &&
    isJsonStructurallyEqual(previous.labelDefaults, current.labelDefaults) &&
    isStrokeBindingsEqual(previous.stroke, current.stroke));

/** 保留等价解析结果；canonicalPath 与以其声明对象为键的绑定 Map 必须成组复用 */
export const retainPathResolution = (
  previous: PathResolution | null | undefined,
  current: PathResolution,
): PathResolution => {
  if (previous == null || previous === current) return current;
  if (isPathResolutionEqual(previous, current))
    return {
      ...current,
      canonicalPath: previous.canonicalPath,
      ...(previous.definitionPath === undefined ? {} : { definitionPath: previous.definitionPath }),
      stroke: previous.stroke,
    };
  return {
    ...current,
    canonicalPath: {
      ...current.canonicalPath,
      // schema 已执行，只有解析后的值等价才保留旧成员；不凭原始 children 身份跳过 transform
      children: isJsonStructurallyEqual(previous.canonicalPath.children, current.canonicalPath.children)
        ? previous.canonicalPath.children
        : current.canonicalPath.children,
      label: isJsonStructurallyEqual(previous.canonicalPath.label, current.canonicalPath.label)
        ? previous.canonicalPath.label
        : current.canonicalPath.label,
    },
  };
};
