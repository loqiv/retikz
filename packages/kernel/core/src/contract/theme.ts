import type { IRThemeTokens } from '../schemas';
import type { ThemeMode } from '../shared';

/** 主题解析函数接收的环境上下文 */
export type ThemeResolveContext = Readonly<{
  /** 当前主题的明暗模式 */
  mode: ThemeMode;
}>;

/**
 * 外部主题相对 Core 内置基线的稀疏 Token 覆写，与 `IRScene.theme` 抽象层同构
 * @description 推荐以 `{ tokens, dark }` 无模式分支地同时声明明暗覆写；`context.mode` 仅用于算法派生场景
 */
export type ThemeTokenOverrides = Readonly<{
  /** 默认（light）抽象视觉 Token 覆写 */
  tokens?: IRThemeTokens;
  /** 暗色（dark）抽象视觉 Token 覆写 */
  dark?: IRThemeTokens;
}>;

/** 可注册的外部主题定义 */
export type ThemeDefinition = Readonly<{
  /** 供 `IRScene.theme.name` 引用的唯一名称 */
  name: string;
  /** 返回相对 Core 内置基线的稀疏 `tokens` / `dark` 覆写 */
  resolve: (context: ThemeResolveContext) => ThemeTokenOverrides;
}>;

/**
 * 声明外部主题定义，提供静态类型检查
 * @param definition 主题名称与 Token 解析函数
 * @returns 原样返回主题定义
 */
export const defineTheme = (definition: ThemeDefinition): ThemeDefinition => definition;
