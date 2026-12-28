import { mergeDefinedProperties } from '@retikz/foundation';

import { BUILTIN_DEFAULTS } from '../../providers';
import { StyleChannel } from '../../schemas';
import type { IRNodeDefault, IRNodeStyle, IRPathDefault, IRPathStyle, IRScope, IRStyleDefaults } from '../../schemas';
import { mergeArrowDefaults, mergeMarkDefaults } from './arrow';
import { mergeNodeLabelDefaults, mergePathLabelDefaults } from './label';
import { mergeFont, mergeGraphicStyle } from './merge';
import type { MergedStyleDefaults } from './types';

/** 只读空默认样式单例，用于禁用默认继承或初始化无 Scope 覆写的根节点 */
export const EMPTY_STYLE_DEFAULTS: Readonly<MergedStyleDefaults> = Object.freeze({});

const applyStyleDefaults = (
  base: MergedStyleDefaults | undefined,
  patch: IRStyleDefaults | undefined,
): MergedStyleDefaults => {
  if (patch === undefined) return base ?? EMPTY_STYLE_DEFAULTS;

  const { style, node: nodeDefaults, path: pathDefaults } = patch;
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
  }

  return {
    ...(node === undefined ? {} : { node }),
    ...(path === undefined ? {} : { path }),
  };
};

const freezeDefaults = (defaults: MergedStyleDefaults): MergedStyleDefaults => {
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
    if (defaults.path.label !== undefined) Object.freeze(defaults.path.label);
    if (defaults.path.arrow !== undefined) Object.freeze(defaults.path.arrow);
    if (defaults.path.mark !== undefined) Object.freeze(defaults.path.mark);
    Object.freeze(defaults.path);
  }
  return Object.freeze(defaults);
};

const DEFAULT_CORE_THEME_DEFAULTS: MergedStyleDefaults = freezeDefaults(
  applyStyleDefaults(EMPTY_STYLE_DEFAULTS, BUILTIN_DEFAULTS),
);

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
  reusableNode?: MergedStyleDefaults['node'],
  reusablePath?: MergedStyleDefaults['path'],
): MergedStyleDefaults => {
  if (override === EMPTY_STYLE_DEFAULTS || (override.node === undefined && override.path === undefined)) return base;
  if (base === EMPTY_STYLE_DEFAULTS || (base.node === undefined && base.path === undefined)) return override;

  const node =
    reusableNode !== undefined
      ? reusableNode
      : override.node === undefined
        ? base.node
        : base.node === undefined
          ? override.node
          : (() => {
              const mergedFont = mergeFont(base.node.style.font, override.node.style.font);
              const mergedStyle = mergeGraphicStyle(base.node.style, override.node.style);
              if (mergedFont !== undefined) mergedStyle.font = mergedFont;
              const mergedLabel =
                override.node.label === undefined
                  ? base.node.label
                  : base.node.label === undefined
                    ? override.node.label
                    : mergeNodeLabelDefaults(base.node.label, override.node.label);
              return {
                geometry: mergeDefinedProperties([base.node.geometry, override.node.geometry]),
                style: mergedStyle,
                ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
                layout: mergeDefinedProperties([base.node.layout, override.node.layout]),
              };
            })();

  const path =
    reusablePath !== undefined
      ? reusablePath
      : override.path === undefined
        ? base.path
        : base.path === undefined
          ? override.path
          : (() => {
              const mergedLabel =
                override.path.label === undefined
                  ? base.path.label
                  : base.path.label === undefined
                    ? override.path.label
                    : mergePathLabelDefaults(base.path.label, override.path.label);
              return {
                geometry: mergeDefinedProperties([base.path.geometry, override.path.geometry]),
                style: mergeGraphicStyle(base.path.style, override.path.style),
                ...(mergedLabel === undefined ? {} : { label: mergedLabel }),
                arrow:
                  override.path.arrow === undefined
                    ? base.path.arrow
                    : mergeArrowDefaults(base.path.arrow ?? {}, override.path.arrow),
                mark:
                  override.path.mark === undefined
                    ? base.path.mark
                    : mergeMarkDefaults(base.path.mark ?? {}, override.path.mark),
              };
            })();

  return {
    ...(node === undefined ? {} : { node }),
    ...(path === undefined ? {} : { path }),
  };
};

/**
 * 合并两份原始稀疏 `IRStyleDefaults` 配置
 * @description 保持跨通道优先级一致：当 `override.style` 存在且 `base.node?.style` / `base.path?.style` 存在时，先将 `override.style` 叠在旧通道样式上，再叠 `override.node?.style` / `override.path?.style`
 * @param base 基础稀疏默认样式配置
 * @param override 覆盖层稀疏默认样式配置
 * @returns 合并后的稀疏默认样式配置；两侧均省略时返回 `undefined`
 */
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

  return {
    ...(style === undefined ? {} : { style }),
    ...(node === undefined ? {} : { node }),
    ...(path === undefined ? {} : { path }),
  };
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

/** 按 `reset` 清除 Scope 链路指定通道后合并当前作用域与父级 Scope 默认配置；不影响全局 `theme.defaults` */
export const mergeScopeDefaults = (
  defaults: IRScope['defaults'],
  parent: MergedStyleDefaults = EMPTY_STYLE_DEFAULTS,
): MergedStyleDefaults => {
  if (defaults === undefined) return parent;

  const { reset, ...stylePatch } = defaults;
  const cutsStyleChannel = (channel: StyleChannel): boolean =>
    reset === undefined || reset === false ? false : reset === true || reset.includes(channel);

  const cutsNode = cutsStyleChannel(StyleChannel.Node) && parent.node !== undefined;
  const cutsPath = cutsStyleChannel(StyleChannel.Path) && parent.path !== undefined;
  const trimmedParent: MergedStyleDefaults =
    !cutsNode && !cutsPath
      ? parent
      : {
          ...(cutsNode || parent.node === undefined ? {} : { node: parent.node }),
          ...(cutsPath || parent.path === undefined ? {} : { path: parent.path }),
        };

  if (stylePatch.style === undefined && stylePatch.node === undefined && stylePatch.path === undefined) {
    return trimmedParent.node === undefined && trimmedParent.path === undefined ? EMPTY_STYLE_DEFAULTS : trimmedParent;
  }

  return applyStyleDefaults(trimmedParent, stylePatch);
};
