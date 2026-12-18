import type { CanonicalTheme } from '@retikz/core';
import { ThemeMode } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';

import { mergeThemeFields, resolveRegisteredDefaults } from '../../_link';
import type { FlowThemeDefinition } from '../contract';
import type {
  IRFlowDefaults,
  IRFlowDefaultsEdge,
  IRFlowDefaultsGroup,
  IRFlowDefaultsGroupCaptionText,
  IRFlowDefaultsNode,
  IRFlowLayoutIntent,
} from '../schemas';

/**
 * 合并两层稀疏 Flow 布局意图，高优先级覆盖中非 `undefined` 的字段替换基础值
 * @param base 基础布局意图
 * @param override 高优先级覆盖意图
 * @returns 合并后的布局意图对象
 */
export const mergeFlowLayoutIntent = (
  base: IRFlowLayoutIntent | undefined,
  override: IRFlowLayoutIntent | undefined,
): IRFlowLayoutIntent => mergeThemeFields(base, override) ?? {};

/** 合并字体覆盖配置；非空 `override` 整体替换 `base`，空对象沿用 `base` */
const mergeFont = <T extends object>(base: T | undefined, override: T | undefined): T | undefined => {
  const definedOverride = mergeDefinedProperties<Partial<T>>([override]);
  if (Object.keys(definedOverride).length > 0) return definedOverride as T;
  const definedBase = mergeDefinedProperties<Partial<T>>([base]);
  return Object.keys(definedBase).length === 0 ? undefined : (definedBase as T);
};

/** 合并两层节点默认配置（形状、圆角、样式与布局） */
export const mergeFlowNodeDefaults = (
  base: IRFlowDefaultsNode | undefined,
  override: IRFlowDefaultsNode | undefined,
): IRFlowDefaultsNode | undefined => {
  if (base === undefined && override === undefined) return undefined;

  const baseStyle = mergeThemeFields(base?.style, override?.style);
  const font = mergeFont(base?.style?.font, override?.style?.font);
  const style =
    baseStyle === undefined && font === undefined
      ? undefined
      : { ...baseStyle, ...(font === undefined ? {} : { font }) };
  const layout = mergeThemeFields(base?.layout, override?.layout);
  const shape = override?.shape ?? base?.shape;
  const cornerRadius = override?.cornerRadius ?? base?.cornerRadius;

  const result: IRFlowDefaultsNode = {
    ...(shape === undefined ? {} : { shape }),
    ...(cornerRadius === undefined ? {} : { cornerRadius }),
    ...(style === undefined ? {} : { style }),
    ...(layout === undefined ? {} : { layout }),
  };

  return Object.keys(result).length === 0 ? undefined : result;
};

/** 合并两层边默认配置（方向、样式、端标、标签与端点策略） */
export const mergeFlowEdgeDefaults = (
  base: IRFlowDefaultsEdge | undefined,
  override: IRFlowDefaultsEdge | undefined,
): IRFlowDefaultsEdge | undefined => {
  if (base === undefined && override === undefined) return undefined;

  const rawStyle = mergeThemeFields(base?.style, override?.style);
  const style =
    rawStyle !== undefined && override?.style?.color !== undefined && override.style.stroke === undefined
      ? (({ stroke: _stroke, ...rest }) => {
          void _stroke;
          return rest;
        })(rawStyle)
      : rawStyle;
  const labelFont = mergeThemeFields(base?.labelFont, override?.labelFont);
  const source = mergeThemeFields(base?.source, override?.source);
  const target = mergeThemeFields(base?.target, override?.target);
  const direction = override?.direction ?? base?.direction;
  const sourceMarker = override?.sourceMarker !== undefined ? override.sourceMarker : base?.sourceMarker;
  const targetMarker = override?.targetMarker !== undefined ? override.targetMarker : base?.targetMarker;
  const labelTextForeground = override?.labelTextForeground ?? base?.labelTextForeground;
  const labelOpacity = override?.labelOpacity ?? base?.labelOpacity;

  const result: IRFlowDefaultsEdge = {
    ...(direction === undefined ? {} : { direction }),
    ...(style === undefined ? {} : { style }),
    ...(sourceMarker === undefined ? {} : { sourceMarker }),
    ...(targetMarker === undefined ? {} : { targetMarker }),
    ...(labelTextForeground === undefined ? {} : { labelTextForeground }),
    ...(labelFont === undefined ? {} : { labelFont }),
    ...(labelOpacity === undefined ? {} : { labelOpacity }),
    ...(source === undefined ? {} : { source }),
    ...(target === undefined ? {} : { target }),
  };

  return Object.keys(result).length === 0 ? undefined : result;
};

/** 合并分组标题区单条文本的样式与排版默认值；字体配置在每层整体替换 */
const mergeGroupCaptionText = (
  base: IRFlowDefaultsGroupCaptionText | undefined,
  override: IRFlowDefaultsGroupCaptionText | undefined,
): IRFlowDefaultsGroupCaptionText | undefined => {
  const merged = mergeThemeFields(base, override);
  if (merged === undefined) return undefined;

  const { font: _font, ...fields } = merged;
  void _font;
  const font = mergeFont(base?.font, override?.font);
  const result = { ...fields, ...(font === undefined ? {} : { font }) };

  return Object.keys(result).length === 0 ? undefined : result;
};

const mergeGroupDefaults = (
  base: IRFlowDefaultsGroup | undefined,
  override: IRFlowDefaultsGroup | undefined,
): IRFlowDefaultsGroup | undefined => {
  if (base === undefined && override === undefined) return undefined;

  const { caption: baseCaption, ...baseSurface } = base ?? {};
  const { caption: overrideCaption, ...overrideSurface } = override ?? {};
  const surface = mergeThemeFields(baseSurface, overrideSurface);
  const { title: baseTitle, description: baseDescription, ...baseArrangement } = baseCaption ?? {};
  const { title: overrideTitle, description: overrideDescription, ...overrideArrangement } = overrideCaption ?? {};
  const title = mergeGroupCaptionText(baseTitle, overrideTitle);
  const description = mergeGroupCaptionText(baseDescription, overrideDescription);
  const caption =
    baseCaption === undefined && overrideCaption === undefined
      ? undefined
      : {
          ...mergeThemeFields(baseArrangement, overrideArrangement),
          ...(title === undefined ? {} : { title }),
          ...(description === undefined ? {} : { description }),
        };

  return {
    ...(surface === undefined ? {} : surface),
    ...(caption === undefined ? {} : { caption }),
  };
};

/**
 * 按布局间距、节点、分组与边四类目标合并两层 Flow 稀疏默认配置
 * @param base 基础默认配置
 * @param override 高优先级覆盖配置
 * @returns 合并后的 Flow 默认配置
 */
export const mergeFlowDefaults = (
  base: IRFlowDefaults | undefined,
  override: IRFlowDefaults | undefined,
): IRFlowDefaults => {
  const layout = mergeThemeFields(base?.layout, override?.layout);
  const node = mergeFlowNodeDefaults(base?.node, override?.node);
  const group = mergeGroupDefaults(base?.group, override?.group);
  const edge = mergeFlowEdgeDefaults(base?.edge, override?.edge);

  return {
    ...(layout === undefined ? {} : { layout }),
    ...(node === undefined ? {} : { node }),
    ...(group === undefined ? {} : { group }),
    ...(edge === undefined ? {} : { edge }),
  };
};

const defaultFlowThemeCache = new WeakMap<CanonicalTheme, IRFlowDefaults>();

/**
 * 根据当前 Core Theme 生成内置的 Neutral Flow 节点与边默认外观基线
 * @param theme 当前生效的完整 Core Theme
 * @returns 节点主色、同色轻填充、对比文字色以及边默认描边与标签字号的基线配置
 */
export const getDefaultFlowTheme = (theme: CanonicalTheme): IRFlowDefaults => {
  const cached = defaultFlowThemeCache.get(theme);
  if (cached !== undefined) return cached;

  const foreground = theme.mode === ThemeMode.Light ? '#777777' : '#888888';
  const preset: IRFlowDefaults = {
    node: {
      style: {
        color: foreground,
        textColor: 'contrast',
        fill: 0.12,
        stroke: 1,
        strokeWidth: 1,
      },
    },
    edge: {
      style: {
        stroke: foreground,
        strokeWidth: 1,
      },
      labelFont: { size: 'sm' },
    },
  };
  defaultFlowThemeCache.set(theme, preset);
  return preset;
};

/**
 * 按内置 Neutral 基线、当前 Core Theme 对应的命名 Flow 主题定义与实例内联 `defaultFlow` 的顺序解析最终 Flow 默认配置
 * @param theme 当前生效的完整 Core Theme
 * @param styles 按名称索引的 Flow 主题定义注册表
 * @param inline 可选的实例级 `defaultFlow` 覆盖
 * @returns 合并后的 Flow 默认配置
 * @throws {RetikzLinkError} 命名主题未注册时抛出 `LINK_PROVIDER_DEFINITION_NOT_REGISTERED`；主题回调失败时抛出 `LINK_PROVIDER_DEFINITION_CALLBACK_FAILED`
 */
export const resolveFlowTheme = (
  theme: CanonicalTheme,
  styles: ReadonlyMap<string, FlowThemeDefinition>,
  inline?: IRFlowDefaults,
): IRFlowDefaults => {
  const neutral = getDefaultFlowTheme(theme);
  const registered = resolveRegisteredDefaults('Flow', theme, styles);
  return mergeFlowDefaults(mergeFlowDefaults(neutral, registered), inline);
};
