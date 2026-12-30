import { mergeThemes } from '@retikz/core';
import type { IRTheme, ThemeDefinition } from '@retikz/core';
import type { Context, FC, ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';

const EMPTY_THEME_LAYERS: ReadonlyArray<IRTheme> = Object.freeze([]);

/** 向子树 `<Layout>` 注入主题覆盖与主题风格定义的属性 */
export type ThemeProviderProps = {
  /** 注入给子树 `<Layout>` 的部分主题覆盖配置 */
  theme?: IRTheme;
  /** 注入给子树 `<Layout>` 的主题风格定义列表 */
  themeDefinitions?: ReadonlyArray<ThemeDefinition>;
  /** 子节点 */
  children?: ReactNode;
};

/** React 子树由外向内累积的原始主题层上下文（不在渲染期提前合并，避免阻断 `<Layout>` 事务保护） */
const ThemeLayersContext: Context<ReadonlyArray<IRTheme>> = createContext<ReadonlyArray<IRTheme>>(EMPTY_THEME_LAYERS);

/** 子树 `<Layout>` 可继承的主题风格定义上下文 */
const ThemeDefinitionsContext = createContext<ReadonlyArray<ThemeDefinition> | undefined>(undefined);

/** 读取祖先 `<ThemeProvider>` 累积的原始主题层列表（仅供 `<Layout>` 统一在事务边界内合并与校验） */
export const useThemeLayers = (): ReadonlyArray<IRTheme> => useContext(ThemeLayersContext);

/**
 * 读取最近一层上下文提供的主题覆盖配置
 * @returns 合并后的主题覆盖配置；未提供时返回 `undefined`
 */
export const useTheme = (): IRTheme | undefined => {
  const layers = useContext(ThemeLayersContext);
  return useMemo(() => mergeThemes(...layers), [layers]);
};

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
  const parentLayers = useContext(ThemeLayersContext);
  const parentThemeDefinitions = useThemeDefinitions();
  const mergedLayers = useMemo(
    () => (theme === undefined ? parentLayers : [...parentLayers, theme]),
    [parentLayers, theme],
  );
  const mergedThemeDefinitions = useMemo(
    () => mergeThemeDefinitions(parentThemeDefinitions, themeDefinitions),
    [parentThemeDefinitions, themeDefinitions],
  );

  return (
    <ThemeDefinitionsContext.Provider value={mergedThemeDefinitions}>
      <ThemeLayersContext.Provider value={mergedLayers}>{children}</ThemeLayersContext.Provider>
    </ThemeDefinitionsContext.Provider>
  );
};
