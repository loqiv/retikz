import type { CanonicalTheme } from '../../contract';
import type { IRScope } from '../../schemas';
import { ScopePropertiesSchema, ScopeBoundingShape } from '../../schemas';
import { resolveNodeShape } from '../node';
import { resolveAbsoluteTarget, resolveAtDistance, resolvePolarPosition } from '../position';
import { resolveClip } from '../resource';
import {
  EMPTY_STYLE_DEFAULTS,
  mergeMergedStyleDefaults,
  mergeScopeDefaults,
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

/** 确定作用域向子元素传递的默认配置与全局主题，不编译子元素或聚合几何；`Scope.defaults.reset` 仅重置 Scope 链路并保留 `theme.defaults` */
export const resolveScopeInheritance = (
  scope: Pick<IRScope, 'defaults'>,
  parent?: CanonicalScopeInheritance,
): CanonicalScopeInheritance => {
  const theme = parent?.theme ?? DEFAULT_CANONICAL_THEME;
  const parentScopeDefaults = parent?.scopeDefaults ?? EMPTY_STYLE_DEFAULTS;
  if (scope.defaults === undefined) {
    return parent ?? createRootScopeInheritance(theme);
  }
  const scopeDefaults = mergeScopeDefaults(scope.defaults, parentScopeDefaults);
  if (parent !== undefined && scopeDefaults === parentScopeDefaults) return parent;
  if (scopeDefaults === EMPTY_STYLE_DEFAULTS) return createRootScopeInheritance(theme);
  const reusableNode =
    parent !== undefined && scopeDefaults.node === parentScopeDefaults.node ? parent.defaults.node : undefined;
  const reusablePath =
    parent !== undefined && scopeDefaults.path === parentScopeDefaults.path ? parent.defaults.path : undefined;
  const reusablePosition =
    parent !== undefined && scopeDefaults.position === parentScopeDefaults.position
      ? parent.defaults.position
      : undefined;
  const defaults = mergeMergedStyleDefaults(
    theme.defaults,
    scopeDefaults,
    reusableNode,
    reusablePath,
    reusablePosition,
  );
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
  let defaultNodeDistance: number | undefined;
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
    inheritance: resolveScopeInheritance(input, parent),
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
                ? (defaultNodeDistance ??= resolveDefaultPositionDistance(parent.defaults, parent.theme, [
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
    style: { id, meta, zIndex },
    clip: clip === undefined ? undefined : resolveClip(clip, { clipRegistry, irPath: [...irPath, 'clip'] }),
    animations,
  };
};
