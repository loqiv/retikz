import type { IRStyleDefaults, IRThemeClasses, IRThemeTokens } from '../schemas';
import type { CanonicalThemeTokens, ThemeMode, ThemeName } from '../shared';
import type { MergedStyleDefaults } from './scope';

/** 主题解析函数接收的环境上下文 */
export type ThemeResolveContext = Readonly<{
  /** 当前主题的明暗模式 */
  mode: ThemeMode;
}>;

/**
 * 外部主题相对 Core 内置基线的稀疏覆写，与 `IRScene.theme` 同构
 * @description 推荐以 `{ tokens, dark, defaults, classes }` 无模式分支地声明明暗 Token 与图元默认样式；`context.mode` 仅用于算法派生场景
 */
export type ThemeOverrides = Readonly<{
  /** 默认（light）抽象视觉 Token 覆写 */
  tokens?: IRThemeTokens;
  /** 暗色（dark）抽象视觉 Token 覆写 */
  dark?: IRThemeTokens;
  /** 外部主题提供的全局图元默认样式覆写（不含 `reset`） */
  defaults?: IRStyleDefaults;
  /** 可由元素按名称引用的稀疏样式 */
  classes?: IRThemeClasses;
}>;

/** 可注册的外部主题定义 */
export type ThemeDefinition = Readonly<{
  /** 供 `IRScene.theme.name` 引用的唯一名称 */
  name: string;
  /** 返回相对 Core 内置基线的稀疏 `tokens` / `dark` / `defaults` / `classes` 覆写 */
  resolve: (context: ThemeResolveContext) => ThemeOverrides;
}>;

/** 编译期间当前场景生效的全局唯一只读主题（含完整解析态 Token 与已合并根级默认样式） */
export type CanonicalTheme = Readonly<{
  /** 当前主题风格名称 */
  name?: ThemeName;
  /** 当前明暗模式 */
  mode: ThemeMode;
  /** 解析并展开档位后的完整只读 Token 集 */
  tokens: CanonicalThemeTokens;
  /** 已按 `builtin < external < inline` 合并并冻结的全局默认样式通道 */
  defaults: MergedStyleDefaults;
  /** 按外部主题、内联主题顺序合并的具名样式 */
  classes: Readonly<Record<string, MergedStyleDefaults>>;
}>;

/**
 * 声明外部主题定义，提供静态类型检查
 * @param definition 主题名称与解析函数
 * @returns 原样返回主题定义
 */
export const defineTheme = (definition: ThemeDefinition): ThemeDefinition => definition;
