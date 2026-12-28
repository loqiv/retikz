import { mergeThemeTokens } from '@retikz/core';
import type { IRTheme, IRThemeTokens, ThemeDefinition } from '@retikz/core';
import type { Context, FC, ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';

/** 向子树 `<Layout>` 注入主题覆盖与主题风格定义的属性 */
export type ThemeProviderProps = {
  /** 注入给子树 `<Layout>` 的部分主题覆盖配置 */
  theme?: IRTheme;
  /** 注入给子树 `<Layout>` 的主题风格定义列表 */
  themeDefinitions?: ReadonlyArray<ThemeDefinition>;
  /** 子节点 */
  children?: ReactNode;
};

/** React 子树继承的部分主题覆盖上下文 */
const ThemeContext: Context<IRTheme | undefined> = createContext<IRTheme | undefined>(undefined);

/** 子树 `<Layout>` 可继承的主题风格定义上下文 */
const ThemeDefinitionsContext = createContext<ReadonlyArray<ThemeDefinition> | undefined>(undefined);

/** 按字段合并嵌套的主题覆盖配置，`tokens` / `dark` 按域浅合并，未声明字段继续继承上层值 */
export const mergeThemeOverlays = (...layers: ReadonlyArray<IRTheme | undefined>): IRTheme | undefined => {
  let name: IRTheme['name'];
  let mode: IRTheme['mode'];
  let tokens: IRThemeTokens | undefined;
  let dark: IRThemeTokens | undefined;

  for (const layer of layers) {
    if (layer === undefined) continue;
    if (layer.name !== undefined) name = layer.name;
    if (layer.mode !== undefined) mode = layer.mode;
    if (layer.tokens !== undefined) tokens = mergeThemeTokens(tokens, layer.tokens);
    if (layer.dark !== undefined) dark = mergeThemeTokens(dark, layer.dark);
  }

  if (name === undefined && mode === undefined && tokens === undefined && dark === undefined) return undefined;
  return {
    ...(name === undefined ? {} : { name }),
    ...(mode === undefined ? {} : { mode }),
    ...(tokens === undefined ? {} : { tokens }),
    ...(dark === undefined ? {} : { dark }),
  };
};

/**
 * 读取最近一层上下文提供的主题覆盖配置
 * @returns 合并后的主题覆盖配置；未提供时返回 `undefined`
 */
export const useTheme = (): IRTheme | undefined => useContext(ThemeContext);

/**
 * 读取当前上下文提供的主题风格定义列表
 * @returns 合并后的主题定义数组；未提供时返回 `undefined`
 */
export const useThemeDefinitions = (): ReadonlyArray<ThemeDefinition> | undefined =>
  useContext(ThemeDefinitionsContext);

/** 按祖先到局部顺序合并主题风格定义列表，重名检测留给 Core 注册表统一处理 */
export const mergeThemeDefinitions = (
  ambient: ReadonlyArray<ThemeDefinition> | undefined,
  local: ReadonlyArray<ThemeDefinition> | undefined,
): ReadonlyArray<ThemeDefinition> | undefined => {
  if (ambient === undefined) return local;
  if (local === undefined) return ambient;
  return [...ambient, ...local];
};

/**
 * 向后代提供主题覆盖与主题风格定义上下文的组件
 * @description 嵌套使用时按由外向内顺序合并主题字段与定义列表
 */
export const ThemeProvider: FC<ThemeProviderProps> = props => {
  const { theme, themeDefinitions, children } = props;
  const parentTheme = useTheme();
  const parentThemeDefinitions = useThemeDefinitions();
  const mergedTheme = useMemo(() => mergeThemeOverlays(parentTheme, theme), [parentTheme, theme]);
  const mergedThemeDefinitions = useMemo(
    () => mergeThemeDefinitions(parentThemeDefinitions, themeDefinitions),
    [parentThemeDefinitions, themeDefinitions],
  );

  return (
    <ThemeDefinitionsContext.Provider value={mergedThemeDefinitions}>
      <ThemeContext.Provider value={mergedTheme}>{children}</ThemeContext.Provider>
    </ThemeDefinitionsContext.Provider>
  );
};
