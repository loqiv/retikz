import type { CanonicalTheme } from '@retikz/core';
import { resolveBoxSpacing } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';

import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { IRLanePresentationText } from '../foundation/schema';
import type { LaneThemeDefinition } from './contract';
import { getDefaultLaneTheme } from './neutral';
import type { IRLaneDefaults, IRLaneDefaultsPresentationText } from './schema';
import type { CanonicalLaneTextAppearance, CanonicalLaneTheme, CanonicalLaneThemeFrame } from './types';

type LaneDefaultsFrame = NonNullable<IRLaneDefaults['frame']>;

type LaneDefaultsTextStyle = NonNullable<IRLaneDefaultsPresentationText['style']>;

/** 合并非空主题片段；无已定义属性时折叠为空缺 */
export const mergeThemeFields = <T extends object>(base: T | undefined, override: T | undefined): T | undefined => {
  const merged = mergeDefinedProperties<Partial<T>>([base, override]);
  return Object.keys(merged).length === 0 ? undefined : (merged as T);
};

/** 合并字体覆盖配置；非空 `override` 整体替换 `base`，空对象则沿用 `base` */
const mergeFont = <T extends object>(base: T | undefined, override: T | undefined): T | undefined => {
  const definedOverride = mergeDefinedProperties<Partial<T>>([override]);
  return Object.keys(definedOverride).length === 0 ? base : (definedOverride as T);
};

const mergeTextStyle = (
  base: LaneDefaultsTextStyle | undefined,
  override: LaneDefaultsTextStyle | undefined,
): LaneDefaultsTextStyle | undefined => {
  const merged = mergeThemeFields(base, override);
  if (merged === undefined) return undefined;

  const font = mergeFont(base?.font, override?.font);

  return { ...merged, ...(font === undefined ? {} : { font }) };
};

const mergePresentationText = (
  base: IRLaneDefaultsPresentationText | undefined,
  override: IRLaneDefaultsPresentationText | undefined,
): IRLaneDefaultsPresentationText | undefined => {
  if (base === undefined && override === undefined) return undefined;

  const style = mergeTextStyle(base?.style, override?.style);
  const layout = mergeThemeFields(base?.layout, override?.layout);

  return {
    ...(style === undefined ? {} : { style }),
    ...(layout === undefined ? {} : { layout }),
  };
};

/** 按外框与展示区结构合并两层 Diagram 默认配置 */
const mergeLaneDefaults = (base: IRLaneDefaults | undefined, override: IRLaneDefaults | undefined): IRLaneDefaults => {
  const frame = mergeThemeFields(base?.frame, override?.frame);
  const title = mergePresentationText(base?.presentation?.title, override?.presentation?.title);
  const description = mergePresentationText(base?.presentation?.description, override?.presentation?.description);
  const presentation =
    title === undefined && description === undefined
      ? undefined
      : {
          ...(title === undefined ? {} : { title }),
          ...(description === undefined ? {} : { description }),
        };

  return {
    ...(frame === undefined ? {} : { frame }),
    ...(presentation === undefined ? {} : { presentation }),
  };
};

/** 解析命名主题，并按具体图类型保留错误域与失败原因 */
export const resolveRegisteredDefaults = <TDefaults>(
  owner: string,
  theme: CanonicalTheme,
  registry: ReadonlyMap<string, { resolve: (theme: CanonicalTheme) => TDefaults }>,
): TDefaults | undefined => {
  if (theme.name === undefined) return undefined;

  const definition = registry.get(theme.name);
  if (definition === undefined) {
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.ProviderDefinitionNotRegistered,
      message: `${owner} theme '${theme.name}' is not registered.`,
      details: { capability: `${owner.toLowerCase()}-theme`, key: theme.name, availableKeys: [...registry.keys()] },
    });
  }

  try {
    return definition.resolve(theme);
  } catch (cause) {
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.ProviderDefinitionCallbackFailed,
      message: `${owner} theme '${theme.name}' resolution failed.`,
      details: { capability: `${owner.toLowerCase()}-theme`, key: theme.name },
      cause,
    });
  }
};

const resolveLaneThemeFrame = (frame: LaneDefaultsFrame | undefined): CanonicalLaneThemeFrame => ({
  padding: resolveBoxSpacing(frame?.padding ?? 16, 0),
  titleDescriptionGap: frame?.titleDescriptionGap ?? 6,
  headingMainGap: frame?.headingMainGap ?? 16,
  drawingLegendGap: frame?.drawingLegendGap ?? 16,
  cornerRadius: frame?.cornerRadius ?? 0,
  ...(frame?.background === undefined ? {} : { background: frame.background }),
  ...(frame?.border === undefined ? {} : { border: frame.border }),
});

const resolveLaneThemeText = (slice: IRLaneDefaultsPresentationText | undefined): CanonicalLaneTextAppearance => ({
  textColor: slice?.style?.textColor ?? '#000000',
  opacity: slice?.style?.opacity ?? 1,
  font: slice?.style?.font ?? {},
  textAlign: slice?.layout?.textAlign ?? 'start',
  lineHeight: slice?.layout?.lineHeight ?? 20,
  ...(slice?.layout?.maxTextWidth === undefined ? {} : { maxTextWidth: slice.layout.maxTextWidth }),
});

/**
 * 按内置 Neutral 基线、已注册命名主题与实例内联默认配置的顺序解析完整 Diagram 主题
 * @param theme 当前生效的完整 Core Theme
 * @param styles 按名称索引的 Diagram 主题定义注册表
 * @param inline 可选的实例级 `defaultLane` 覆盖
 * @returns 冻结的完整 Diagram 主题配置
 * @throws {RetikzLaneError} 命名主题未注册时抛出 `LANE_PROVIDER_DEFINITION_NOT_REGISTERED`；主题回调失败时抛出 `LANE_PROVIDER_DEFINITION_CALLBACK_FAILED`
 */
export const resolveLaneTheme = (
  theme: CanonicalTheme,
  styles: ReadonlyMap<string, LaneThemeDefinition>,
  inline?: IRLaneDefaults,
): CanonicalLaneTheme => {
  const neutral = getDefaultLaneTheme(theme);
  const registered = resolveRegisteredDefaults('Lane', theme, styles);
  const defaults = mergeLaneDefaults(mergeLaneDefaults(neutral, registered), inline);

  return Object.freeze({
    frame: resolveLaneThemeFrame(defaults.frame),
    presentation: {
      title: resolveLaneThemeText(defaults.presentation?.title),
      description: resolveLaneThemeText(defaults.presentation?.description),
    },
  });
};

const mergePresentationTextOverride = (
  base: CanonicalLaneTextAppearance,
  override: IRLanePresentationText,
): CanonicalLaneTextAppearance => {
  const style = override.style;
  const layout = override.layout;
  const font = mergeFont(base.font, style?.font);

  return {
    ...base,
    ...(style?.textColor === undefined ? {} : { textColor: style.textColor }),
    ...(style?.opacity === undefined ? {} : { opacity: style.opacity }),
    ...(font === undefined ? {} : { font }),
    ...(layout?.textAlign === undefined ? {} : { textAlign: layout.textAlign }),
    ...(layout?.lineHeight === undefined ? {} : { lineHeight: layout.lineHeight }),
    ...(layout?.maxTextWidth === undefined ? {} : { maxTextWidth: layout.maxTextWidth }),
  };
};

/**
 * 将单个标题或说明文本区的局部样式与排版覆盖合并到主题基线外观中
 * @param text 实例级标题或说明文本区配置
 * @param appearance 主题解析得到的基线文字外观
 * @returns 最终用于渲染该文本区的文字外观
 */
export const mergeLanePresentationTextAppearance = (
  text: IRLanePresentationText,
  appearance: CanonicalLaneTextAppearance,
): CanonicalLaneTextAppearance => mergePresentationTextOverride(appearance, text);
