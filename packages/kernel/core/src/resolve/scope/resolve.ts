import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import type { IRScope } from '../../schemas';
import { ScopePropertiesSchema, ScopeBoundingShape } from '../../schemas';
import type { CompositeRegistry } from '../composite';
import { resolveNodeShape } from '../node';
import { resolveAbsoluteTarget, resolveAtDistance, resolvePolarPosition } from '../position';
import { resolveClip } from '../resource';
import {
  EMPTY_STYLE_DEFAULTS,
  assertClassValue,
  dedupeClassNames,
  inspectInlineDefaultsKeys,
  mergeMergedStyleDefaults,
  mergeScopeDefaults,
  resolveClassStyleDefaults,
  resolveCompositeDefaultsMap,
  resolveDefaultPositionDistance,
} from '../style';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import type { CanonicalScope, CanonicalScopeInheritance, ScopeResolveContext } from './types';

const DEFAULT_SCOPE_POSITION = ScopePropertiesSchema.shape.position.parse(undefined);

const ROOT_INHERITANCE_CACHE = new WeakMap<CanonicalTheme, CanonicalScopeInheritance>();

const DEFAULT_ROOT_INHERITANCE: CanonicalScopeInheritance = Object.freeze({
  theme: DEFAULT_CANONICAL_THEME,
  scopeDefaults: EMPTY_STYLE_DEFAULTS,
  defaults: DEFAULT_CANONICAL_THEME.defaults,
});

ROOT_INHERITANCE_CACHE.set(DEFAULT_CANONICAL_THEME, DEFAULT_ROOT_INHERITANCE);

/**
 * 构造并缓存指定全局主题对应的根作用域继承环境（同一冻结 `CanonicalTheme` 返回稳定引用）
 * @param theme 全局规范化主题；省略时使用 `DEFAULT_CANONICAL_THEME`
 * @returns 冻结的根级 `CanonicalScopeInheritance`
 */
export const createRootScopeInheritance = (
  theme: CanonicalTheme = DEFAULT_CANONICAL_THEME,
): CanonicalScopeInheritance => {
  const cached = ROOT_INHERITANCE_CACHE.get(theme);
  if (cached !== undefined) return cached;
  const created: CanonicalScopeInheritance = Object.freeze({
    theme,
    scopeDefaults: EMPTY_STYLE_DEFAULTS,
    defaults: theme.defaults,
  });
  ROOT_INHERITANCE_CACHE.set(theme, created);
  return created;
};

/**
 * 按继承屏障、当前类、局部默认值的顺序确定后代样式
 * @param scope 局部默认配置与类声明
 * @param parent 父级有效继承态
 * @param composites 当前场景复合注册表，省略时跳过领域校验
 * @param irPath 作用域的源路径
 * @returns 保留全局主题与局部覆写的有效继承态
 * @throws 非法类名或复合默认配置触发 RetikzCoreError
 */
export const resolveScopeInheritance = (
  scope: Pick<IRScope, 'defaults' | 'class'>,
  parent?: CanonicalScopeInheritance,
  composites?: CompositeRegistry,
  irPath: PropertyPath = [],
): CanonicalScopeInheritance => {
  const theme = parent?.theme ?? DEFAULT_CANONICAL_THEME;
  const parentScopeDefaults = parent?.scopeDefaults ?? EMPTY_STYLE_DEFAULTS;
  if (scope.defaults === undefined && scope.class === undefined) {
    return parent ?? createRootScopeInheritance(theme);
  }
  let local = scope.defaults;
  if (local !== undefined) {
    const path = [...irPath, 'defaults'];
    const hasCompositeKeys = inspectInlineDefaultsKeys(local, path, true);
    if (hasCompositeKeys && composites !== undefined) {
      local = resolveCompositeDefaultsMap(local, { path, composites, kind: 'inline' });
    }
  }
  if (scope.class !== undefined) assertClassValue(scope.class, [...irPath, 'class']);
  const classDefaults = resolveClassStyleDefaults(scope.class, theme.classes);
  const scopeDefaults = mergeScopeDefaults(local, parentScopeDefaults, classDefaults);
  if (parent !== undefined && scopeDefaults === parentScopeDefaults) return parent;
  if (scopeDefaults === EMPTY_STYLE_DEFAULTS) return createRootScopeInheritance(theme);
  const defaults = mergeMergedStyleDefaults(theme.defaults, scopeDefaults, {
    composites:
      parent !== undefined && scopeDefaults.composites === parentScopeDefaults.composites
        ? parent.defaults.composites
        : undefined,
    node: parent !== undefined && scopeDefaults.node === parentScopeDefaults.node ? parent.defaults.node : undefined,
    path: parent !== undefined && scopeDefaults.path === parentScopeDefaults.path ? parent.defaults.path : undefined,
    position:
      parent !== undefined && scopeDefaults.position === parentScopeDefaults.position
        ? parent.defaults.position
        : undefined,
  });
  return { theme, scopeDefaults, defaults };
};

/** 在子树执行前确定继承、包络能力及分组配置 */
export const resolveScope = (input: Omit<IRScope, 'children'>, context: ScopeResolveContext): CanonicalScope => {
  const {
    id,
    meta,
    zIndex,
    localNamespace = false,
    boundingShape = ScopeBoundingShape.Rectangle,
    transforms = [],
    clip,
    animations = [],
    position: inputPosition,
  } = input;
  const { parent, shapeRegistry, clipRegistry, irPath } = context;
  const position = inputPosition ?? DEFAULT_SCOPE_POSITION;
  let defaultPositionDistance: number | undefined;
  const shape = resolveNodeShape({
    node: {
      shape:
        boundingShape === ScopeBoundingShape.Circle
          ? { type: 'ellipse', params: { circumscribe: 'equal' } }
          : 'rectangle',
    },
    shapeRegistry,
    scaleX: 1,
    scaleY: 1,
    irPath,
  });
  return {
    inheritance: resolveScopeInheritance(input, parent, context.compositeRegistry, irPath),
    localNamespace,
    envelope: { kind: boundingShape, shape },
    transform: {
      position: Array.isArray(position) ? position : { ...position, selfAnchor: position.selfAnchor ?? 'center' },
      transforms: transforms.map((transform, index) => {
        switch (transform.kind) {
          case 'rotate':
            return { ...transform, pivot: transform.pivot ?? 'origin' };
          case 'scale':
            return { ...transform, y: transform.y ?? transform.x, pivot: transform.pivot ?? 'origin' };
          case 'polar-translate':
            return { ...transform, ...resolvePolarPosition(transform) };
          case 'at-translate': {
            const distance =
              transform.distance === undefined
                ? (defaultPositionDistance ??= resolveDefaultPositionDistance(parent.defaults, parent.theme, [
                    ...irPath,
                    'transforms',
                    index,
                    'distance',
                  ]))
                : resolveAtDistance(transform.distance, undefined, parent.theme, [
                    ...irPath,
                    'transforms',
                    index,
                    'distance',
                  ]);
            return { ...transform, distance };
          }
          case 'offset-translate':
            return {
              ...transform,
              of:
                typeof transform.of === 'string' || Array.isArray(transform.of)
                  ? transform.of
                  : resolvePolarPosition(transform.of),
              offset: transform.offset ?? [0, 0],
            };
          case 'between-translate':
            return {
              ...transform,
              between: [resolveAbsoluteTarget(transform.between[0]), resolveAbsoluteTarget(transform.between[1])],
            };
          default:
            return transform;
        }
      }),
    },
    style: { id, meta, zIndex, classes: dedupeClassNames(input.class) },
    clip: clip === undefined ? undefined : resolveClip(clip, { clipRegistry, irPath: [...irPath, 'clip'] }),
    animations,
  };
};
