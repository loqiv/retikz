import { mergeDefinedProperties } from '@retikz/foundation';
import type { JsonObject, PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { BUILTIN_DEFAULTS, DEFAULT_POSITION_DISTANCE, getDefaultCoreThemeTokens } from '../../providers';
import { isValidCompositeDefaultKey } from '../../schemas';
import type {
  CompositeDefaultKey,
  IRNodeDefault,
  IRNodeStyle,
  IRPathDefault,
  IRPathStyle,
  IRPositionDefault,
  IRScopeDefaults,
  IRStyleDefaults,
  IRThemeClasses,
} from '../../schemas';
import { ThemeMode } from '../../shared';
import { resolveSpacingToken } from '../theme-tokens';
import { mergeArrowDefaults, mergeMarkDefaults } from './arrow';
import { mergeNodeLabelDefaults, mergePathLabelDefaults } from './label';
import { mergeFont, mergeGraphicStyle } from './merge';
import type { MergedStyleDefaults } from './types';

/** 只读空默认样式单例，用于禁用默认继承或初始化无 Scope 覆写的根节点 */
export const EMPTY_STYLE_DEFAULTS: Readonly<MergedStyleDefaults> = Object.freeze({});

const DEFAULT_POSITION_DISTANCE_PATH: PropertyPath = Object.freeze(['defaults', 'position', 'distance']);

const EMPTY_COMPOSITE_DEFAULTS: ReadonlyArray<never> = Object.freeze([]);

/** 记录在作用域链中经过 `pin: boolean` 截断的节点默认通道，确保两层折叠不复活被清除的全局 pin 字段 */
const PIN_REPLACED_NODE_CHANNELS = new WeakSet<object>();

/** 记录 `path.style.color` 来自类层（`Scope.class` / `Path.class`）且未被后续显式 `stroke` 或非类 `color` 覆写的路径通道 */
const CLASS_COLOR_PATH_CHANNELS = new WeakSet<object>();

type CompositeLayers = Record<CompositeDefaultKey, ReadonlyArray<Readonly<JsonObject>>>;

/** 只复制增加覆写的表和同键层列表，保留其它组件的列表引用 */
const mergeCompositeLayers = (base?: CompositeLayers, override?: CompositeLayers): CompositeLayers | undefined => {
  if (override === undefined) return base;
  if (base === undefined) return override;
  const result = { ...base };
  for (const key of Object.keys(override) as Array<CompositeDefaultKey>) {
    const previous = Object.hasOwn(base, key) ? base[key] : EMPTY_COMPOSITE_DEFAULTS;
    const layers = override[key];
    result[key] = previous.length === 0 ? layers : [...previous, ...layers];
  }
  return result;
};

const isEmptyDefaults = (defaults: MergedStyleDefaults): boolean =>
  defaults === EMPTY_STYLE_DEFAULTS ||
  (defaults.position === undefined &&
    defaults.node === undefined &&
    defaults.path === undefined &&
    defaults.composites === undefined);

const applyStyleDefaults = (
  base: MergedStyleDefaults | undefined,
  patch: IRStyleDefaults | undefined,
  isClassLayer = false,
): MergedStyleDefaults => {
  if (patch === undefined) return base ?? EMPTY_STYLE_DEFAULTS;

  let additions: CompositeLayers | undefined;
  for (const key in patch) {
    if (!Object.hasOwn(patch, key) || !key.includes(':') || !isValidCompositeDefaultKey(key)) continue;
    const layer: unknown = patch[key];
    if (layer === undefined) continue;
    additions ??= { ...base?.composites };
    const previous = base?.composites !== undefined && Object.hasOwn(base.composites, key) ? base.composites[key] : [];
    additions[key] = [...previous, layer as Readonly<JsonObject>];
  }
  const composites = additions ?? base?.composites;
  const { style, position: positionDefaults, node: nodeDefaults, path: pathDefaults } = patch;
  if (
    style === undefined &&
    positionDefaults === undefined &&
    nodeDefaults === undefined &&
    pathDefaults === undefined &&
    composites === base?.composites
  ) {
    return base ?? EMPTY_STYLE_DEFAULTS;
  }
  const position: IRPositionDefault | undefined =
    positionDefaults === undefined ? base?.position : mergeDefinedProperties([base?.position, positionDefaults]);
  let node = base?.node;
  let path = base?.path;

  if (style !== undefined || nodeDefaults !== undefined) {
    const { style: nodeStyle, layout, label, ...geometry } = nodeDefaults ?? {};
    const mergedFont = mergeFont(node?.style.font, nodeStyle?.font);
    const mergedNodeStyle = mergeGraphicStyle<IRNodeStyle>(node?.style, style, nodeStyle);
    if (mergedFont !== undefined) mergedNodeStyle.font = mergedFont;
    const mergedLabel =
      node?.label === undefined && label === undefined ? undefined : mergeNodeLabelDefaults(node?.label, label);
    node = {
      geometry: mergeDefinedProperties([node?.geometry, geometry]),
      style: mergedNodeStyle,
      ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
      layout: mergeDefinedProperties([node?.layout, layout]),
    };
    if (typeof label?.pin === 'boolean' || (base?.node !== undefined && PIN_REPLACED_NODE_CHANNELS.has(base.node))) {
      PIN_REPLACED_NODE_CHANNELS.add(node);
    }
  }

  if (style !== undefined || pathDefaults !== undefined) {
    const { style: pathStyle, label, arrow, mark, ...geometry } = pathDefaults ?? {};
    const mergedLabel =
      path?.label === undefined && label === undefined ? undefined : mergePathLabelDefaults(path?.label, label);
    path = {
      geometry: mergeDefinedProperties([path?.geometry, geometry]),
      style: mergeGraphicStyle(path?.style, style, pathStyle),
      ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
      arrow: arrow === undefined ? path?.arrow : mergeArrowDefaults(path?.arrow ?? {}, arrow),
      mark: mark === undefined ? path?.mark : mergeMarkDefaults(path?.mark ?? {}, mark),
    };
    const setsColor = style?.color !== undefined || pathStyle?.color !== undefined;
    const overridesStroke = style?.stroke !== undefined || pathStyle?.stroke !== undefined;
    const carriesClassColor = base?.path !== undefined && CLASS_COLOR_PATH_CHANNELS.has(base.path);
    if (
      isClassLayer
        ? setsColor || (!overridesStroke && carriesClassColor)
        : !overridesStroke && !setsColor && carriesClassColor
    ) {
      CLASS_COLOR_PATH_CHANNELS.add(path);
    }
  }

  return {
    ...(composites === undefined ? {} : { composites }),
    ...(position === undefined ? {} : { position }),
    ...(node === undefined ? {} : { node }),
    ...(path === undefined ? {} : { path }),
  };
};

const freezeDefaults = (defaults: MergedStyleDefaults): MergedStyleDefaults => {
  if (defaults.composites !== undefined) {
    for (const layers of Object.values(defaults.composites)) Object.freeze(layers);
    Object.freeze(defaults.composites);
  }
  if (defaults.position !== undefined) Object.freeze(defaults.position);
  if (defaults.node !== undefined) {
    Object.freeze(defaults.node.geometry);
    Object.freeze(defaults.node.style);
    if (defaults.node.style.font !== undefined) Object.freeze(defaults.node.style.font);
    Object.freeze(defaults.node.layout);
    if (defaults.node.label !== undefined) Object.freeze(defaults.node.label);
    Object.freeze(defaults.node);
  }
  if (defaults.path !== undefined) {
    Object.freeze(defaults.path.geometry);
    Object.freeze(defaults.path.style);
    if (defaults.path.label !== undefined) {
      if (defaults.path.label.font !== undefined) Object.freeze(defaults.path.label.font);
      Object.freeze(defaults.path.label);
    }
    if (defaults.path.arrow !== undefined) Object.freeze(defaults.path.arrow);
    if (defaults.path.mark !== undefined) Object.freeze(defaults.path.mark);
    Object.freeze(defaults.path);
  }
  return Object.freeze(defaults);
};

/** 仅裁切外层作用域的累积值，未命中的通道保持引用 */
const trimScopeDefaults = (parent: MergedStyleDefaults, reset: IRScopeDefaults['reset']): MergedStyleDefaults => {
  if (!reset || parent === EMPTY_STYLE_DEFAULTS) return parent;
  if (reset === true) return EMPTY_STYLE_DEFAULTS;
  let trimmed = parent;
  let remainingComposites: CompositeLayers | undefined;
  let compositesTouched = false;
  for (const channel of reset) {
    if (channel.includes(':') && isValidCompositeDefaultKey(channel)) {
      const currentComposites = compositesTouched ? remainingComposites : trimmed.composites;
      if (currentComposites === undefined || !Object.hasOwn(currentComposites, channel)) continue;
      if (!compositesTouched) {
        remainingComposites = { ...currentComposites };
        compositesTouched = true;
      }
      delete remainingComposites![channel];
    } else if ((channel === 'position' || channel === 'node' || channel === 'path') && trimmed[channel] !== undefined) {
      if (trimmed === parent) trimmed = { ...parent };
      delete trimmed[channel];
    }
  }
  if (compositesTouched) {
    if (trimmed === parent) trimmed = { ...parent };
    if (Object.keys(remainingComposites!).length > 0) trimmed.composites = remainingComposites;
    else delete trimmed.composites;
  }
  return isEmptyDefaults(trimmed) ? EMPTY_STYLE_DEFAULTS : trimmed;
};

const DEFAULT_CORE_THEME_DEFAULTS: MergedStyleDefaults = freezeDefaults(
  applyStyleDefaults(EMPTY_STYLE_DEFAULTS, BUILTIN_DEFAULTS),
);

/** 只查询类表自身声明，避免误用原型方法 */
export const readOwnClassDefaults = <TDefaults>(
  classes: Readonly<Record<string, TDefaults>> | undefined,
  name: string,
): TDefaults | undefined => (classes !== undefined && Object.hasOwn(classes, name) ? classes[name] : undefined);

/**
 * 从当前有效继承态提取一个复合组件的有序覆写层
 * @param composites 已规范化的复合组件默认通道
 * @param key 以冒号分隔的命名空间与组件类型；省略时直接返回冻结空数组
 * @returns 自有键对应的全部覆写层，无命中时复用冻结空数组
 */
export const readOwnCompositeDefaults = (
  composites: MergedStyleDefaults['composites'],
  key: CompositeDefaultKey | undefined,
): ReadonlyArray<Readonly<JsonObject>> =>
  key !== undefined && composites !== undefined && Object.hasOwn(composites, key)
    ? composites[key]
    : EMPTY_COMPOSITE_DEFAULTS;

/** 合并两份已规范化的节点默认通道 */
export const mergeNodeChannel = (
  base: MergedStyleDefaults['node'],
  override: MergedStyleDefaults['node'],
): MergedStyleDefaults['node'] => {
  if (override === undefined) return base;
  if (base === undefined) return override;
  const mergedFont = mergeFont(base.style.font, override.style.font);
  const mergedStyle = mergeGraphicStyle(base.style, override.style);
  if (mergedFont !== undefined) mergedStyle.font = mergedFont;
  const replacePin = PIN_REPLACED_NODE_CHANNELS.has(override);
  const mergedLabel =
    override.label === undefined
      ? base.label
      : base.label === undefined
        ? override.label
        : mergeNodeLabelDefaults(base.label, override.label, replacePin);
  const merged = {
    geometry: mergeDefinedProperties([base.geometry, override.geometry]),
    style: mergedStyle,
    ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
    layout: mergeDefinedProperties([base.layout, override.layout]),
  };
  if (replacePin || PIN_REPLACED_NODE_CHANNELS.has(base)) {
    PIN_REPLACED_NODE_CHANNELS.add(merged);
  }
  return merged;
};

/** 判断路径默认通道的当前有效主色是否来自类层且未被后续显式 `stroke` 或非类 `color` 覆写 */
export const hasClassPathChannelColor = (path: MergedStyleDefaults['path'] | undefined): boolean =>
  path !== undefined && CLASS_COLOR_PATH_CHANNELS.has(path);

/** 合并两份已规范化的路径默认通道 */
export const mergePathChannel = (
  base: MergedStyleDefaults['path'],
  override: MergedStyleDefaults['path'],
): MergedStyleDefaults['path'] => {
  if (override === undefined) return base;
  if (base === undefined) return override;
  const mergedLabel =
    override.label === undefined
      ? base.label
      : base.label === undefined
        ? override.label
        : mergePathLabelDefaults(base.label, override.label);
  const merged = {
    geometry: mergeDefinedProperties([base.geometry, override.geometry]),
    style: mergeGraphicStyle(base.style, override.style),
    ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
    arrow: override.arrow === undefined ? base.arrow : mergeArrowDefaults(base.arrow ?? {}, override.arrow),
    mark: override.mark === undefined ? base.mark : mergeMarkDefaults(base.mark ?? {}, override.mark),
  };
  if (
    CLASS_COLOR_PATH_CHANNELS.has(override) ||
    (override.style.stroke === undefined && CLASS_COLOR_PATH_CHANNELS.has(base))
  ) {
    CLASS_COLOR_PATH_CHANNELS.add(merged);
  }
  return merged;
};

/**
 * 解析当前生效的方向定位缺省距离（支持有限数值与 `$spacing.*` Token）
 * @param defaults 当前生效的合并默认配置；省略时回退 `theme.defaults`
 * @param theme 当前场景主题（用于解析 `$spacing.*` 与兜底根级默认）
 * @param fieldPath 诊断定位路径
 * @returns 解析后的数值距离
 */
export const resolveDefaultPositionDistance = (
  defaults: MergedStyleDefaults | undefined,
  theme?: CanonicalTheme,
  fieldPath: PropertyPath = DEFAULT_POSITION_DISTANCE_PATH,
): number => {
  const raw = defaults?.position?.distance ?? theme?.defaults.position?.distance ?? DEFAULT_POSITION_DISTANCE;
  if (typeof raw === 'number') return raw;
  return resolveSpacingToken(raw, (theme?.tokens ?? getDefaultCoreThemeTokens(ThemeMode.Light)).spacing, fieldPath);
};

/**
 * 将一份稀疏 `IRStyleDefaults` 补丁按通道合并到规范化 `MergedStyleDefaults` 上
 * @param base 基础规范化默认样式通道
 * @param patch 稀疏图元默认样式覆写（不含 `reset`）
 * @returns 合并后的规范化默认样式通道；`patch` 省略时返回 `base ?? EMPTY_STYLE_DEFAULTS`
 */
export const mergeStyleDefaults = (
  base: MergedStyleDefaults | undefined,
  patch: IRStyleDefaults | undefined,
): MergedStyleDefaults => applyStyleDefaults(base, patch);

/** 将两份已规范化的 `MergedStyleDefaults` 合并（如 `theme.defaults` + `scopeDefaults`），无覆写通道零拷贝复用 */
export const mergeMergedStyleDefaults = (
  base: MergedStyleDefaults,
  override: MergedStyleDefaults,
  reusable?: MergedStyleDefaults,
): MergedStyleDefaults => {
  if (isEmptyDefaults(override)) return base;
  if (isEmptyDefaults(base)) return override;

  const composites = reusable?.composites ?? mergeCompositeLayers(base.composites, override.composites);
  const position =
    reusable?.position !== undefined
      ? reusable.position
      : override.position === undefined
        ? base.position
        : base.position === undefined
          ? override.position
          : mergeDefinedProperties([base.position, override.position]);
  const node = reusable?.node ?? mergeNodeChannel(base.node, override.node);
  const path = reusable?.path ?? mergePathChannel(base.path, override.path);

  return {
    ...(composites === undefined ? {} : { composites }),
    ...(position === undefined ? {} : { position }),
    ...(node === undefined ? {} : { node }),
    ...(path === undefined ? {} : { path }),
  };
};

/** 合并两份原始稀疏 `IRStyleDefaults` 配置（保持 `override.style` 位于旧通道与新通道之间的跨通道优先级） */
export const mergeRawStyleDefaults = (
  base: IRStyleDefaults | undefined,
  override: IRStyleDefaults | undefined,
): IRStyleDefaults | undefined => {
  if (override === undefined) return base;
  if (base === undefined) return override;

  const style =
    base.style === undefined
      ? override.style
      : override.style === undefined
        ? base.style
        : mergeGraphicStyle(base.style, override.style);

  let node: IRNodeDefault | undefined = base.node;
  if (override.node !== undefined || (override.style !== undefined && base.node?.style !== undefined)) {
    const { style: baseNodeStyle, layout: baseLayout, label: baseLabel, ...baseGeom } = base.node ?? {};
    const {
      style: overrideNodeStyle,
      layout: overrideLayout,
      label: overrideLabel,
      ...overrideGeom
    } = override.node ?? {};
    const mergedFont = mergeFont(baseNodeStyle?.font, overrideNodeStyle?.font);
    const shouldMergeNodeStyle = baseNodeStyle !== undefined || overrideNodeStyle !== undefined;
    const mergedNodeStyle = shouldMergeNodeStyle
      ? mergeGraphicStyle<IRNodeStyle>(baseNodeStyle, override.style, overrideNodeStyle)
      : undefined;
    if (mergedNodeStyle !== undefined && mergedFont !== undefined) mergedNodeStyle.font = mergedFont;
    const mergedLayout =
      baseLayout === undefined
        ? overrideLayout
        : overrideLayout === undefined
          ? baseLayout
          : mergeDefinedProperties([baseLayout, overrideLayout]);
    const mergedLabel =
      baseLabel === undefined
        ? overrideLabel
        : overrideLabel === undefined
          ? baseLabel
          : mergeNodeLabelDefaults(baseLabel, overrideLabel);
    node = {
      ...mergeDefinedProperties([baseGeom, overrideGeom]),
      ...(mergedNodeStyle === undefined ? {} : { style: mergedNodeStyle }),
      ...(mergedLayout === undefined ? {} : { layout: mergedLayout }),
      ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
    };
  }

  let path: IRPathDefault | undefined = base.path;
  if (override.path !== undefined || (override.style !== undefined && base.path?.style !== undefined)) {
    const { style: basePathStyle, label: baseLabel, arrow: baseArrow, mark: baseMark, ...baseGeom } = base.path ?? {};
    const {
      style: overridePathStyle,
      label: overrideLabel,
      arrow: overrideArrow,
      mark: overrideMark,
      ...overrideGeom
    } = override.path ?? {};
    const shouldMergePathStyle = basePathStyle !== undefined || overridePathStyle !== undefined;
    const mergedPathStyle = shouldMergePathStyle
      ? mergeGraphicStyle<IRPathStyle>(basePathStyle, override.style, overridePathStyle)
      : undefined;
    const mergedLabel =
      baseLabel === undefined
        ? overrideLabel
        : overrideLabel === undefined
          ? baseLabel
          : mergePathLabelDefaults(baseLabel, overrideLabel);
    const mergedArrow =
      baseArrow === undefined
        ? overrideArrow
        : overrideArrow === undefined
          ? baseArrow
          : mergeArrowDefaults(baseArrow, overrideArrow);
    const mergedMark =
      baseMark === undefined
        ? overrideMark
        : overrideMark === undefined
          ? baseMark
          : mergeMarkDefaults(baseMark, overrideMark);
    path = {
      ...mergeDefinedProperties([baseGeom, overrideGeom]),
      ...(mergedPathStyle === undefined ? {} : { style: mergedPathStyle }),
      ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
      ...(mergedArrow === undefined ? {} : { arrow: mergedArrow }),
      ...(mergedMark === undefined ? {} : { mark: mergedMark }),
    };
  }

  const position =
    base.position === undefined
      ? override.position
      : override.position === undefined
        ? base.position
        : mergeDefinedProperties([base.position, override.position]);

  const result: IRStyleDefaults = {
    ...(style === undefined ? {} : { style }),
    ...(position === undefined ? {} : { position }),
    ...(node === undefined ? {} : { node }),
    ...(path === undefined ? {} : { path }),
  };
  for (const key in base) {
    if (!Object.hasOwn(base, key) || !key.includes(':') || !isValidCompositeDefaultKey(key)) continue;
    const layer: unknown = base[key];
    if (layer !== undefined) result[key] = layer as JsonObject;
  }
  for (const key in override) {
    if (!Object.hasOwn(override, key) || !key.includes(':') || !isValidCompositeDefaultKey(key)) continue;
    const layer: unknown = override[key];
    if (layer !== undefined) result[key] = layer as JsonObject;
  }
  return result;
};

/**
 * 返回冻结的 Core 内置默认样式通道
 * @returns 冻结的默认 `MergedStyleDefaults` 单例
 */
export const getDefaultCoreThemeDefaults = (): MergedStyleDefaults => DEFAULT_CORE_THEME_DEFAULTS;

/** 按 `builtin < external < inline` 顺序合并并冻结场景根级默认样式通道 */
export const resolveCoreThemeDefaults = (external?: IRStyleDefaults, inline?: IRStyleDefaults): MergedStyleDefaults => {
  if (external === undefined && inline === undefined) return DEFAULT_CORE_THEME_DEFAULTS;
  let merged = DEFAULT_CORE_THEME_DEFAULTS;
  if (external !== undefined) merged = applyStyleDefaults(merged, external);
  if (inline !== undefined) merged = applyStyleDefaults(merged, inline);
  return freezeDefaults(merged);
};

/** 合并并冻结类表，同名类的复合通道保留外部与内联两层 */
export const resolveCoreThemeClasses = (
  external?: IRThemeClasses,
  inline?: IRThemeClasses,
): CanonicalTheme['classes'] => {
  const classes: Record<string, MergedStyleDefaults> = {};
  for (const layer of [external, inline]) {
    if (layer === undefined) continue;
    for (const name of Object.keys(layer)) {
      classes[name] = applyStyleDefaults(readOwnClassDefaults(classes, name), layer[name], true);
    }
  }
  for (const entry of Object.values(classes)) freezeDefaults(entry);
  return Object.freeze(classes);
};

/** 先截断 Scope 继承，再应用当前类样式与局部默认值 */
export const mergeScopeDefaults = (
  defaults: IRScopeDefaults | undefined,
  parent: MergedStyleDefaults = EMPTY_STYLE_DEFAULTS,
  classDefaults: MergedStyleDefaults = EMPTY_STYLE_DEFAULTS,
): MergedStyleDefaults =>
  applyStyleDefaults(mergeMergedStyleDefaults(trimScopeDefaults(parent, defaults?.reset), classDefaults), defaults);
