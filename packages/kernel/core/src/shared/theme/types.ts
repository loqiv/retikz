import type { CssNamedColor, NonEmptyReadonlyArray, OpenString, ValueOf } from '@retikz/foundation';

/** Theme 明暗环境的闭合取值 */
export const ThemeMode = {
  /** 浅色明暗环境 */
  Light: 'light',
  /** 暗色明暗环境 */
  Dark: 'dark',
} as const;

/** 投影配置省略 `color` 时的默认半透明黑色 */
export const DEFAULT_SHADOW_COLOR = 'rgba(0,0,0,0.5)' as const;

export type ThemeMode = ValueOf<typeof ThemeMode>;

/** 可持久化的开放主题风格名称 */
export type ThemeName = string;

/** 内置前景色对比度层级键 */
export const FOREGROUND_COLOR_KEYS = ['primary', 'secondary', 'muted', 'subtle'] as const;
export type ThemeForegroundColorKey = (typeof FOREGROUND_COLOR_KEYS)[number];

/** 内置背景色空间纵深层级键 */
export const BACKGROUND_COLOR_KEYS = ['base', 'surface', 'subtle'] as const;
export type ThemeBackgroundColorKey = (typeof BACKGROUND_COLOR_KEYS)[number];

/** 内置主次强调色键 */
export const EMPHASIS_COLOR_KEYS = ['primary', 'secondary', 'accent'] as const;
export type ThemeEmphasisColorKey = (typeof EMPHASIS_COLOR_KEYS)[number];

/** 内置状态语义色键 */
export const STATUS_COLOR_KEYS = ['success', 'warning', 'error'] as const;
export type ThemeStatusColorKey = (typeof STATUS_COLOR_KEYS)[number];

/** 内置具名色板键 */
export const BUILTIN_PALETTE_KEYS = ['categorical', 'sequential', 'diverging'] as const;
export type ThemeBuiltinPaletteKey = (typeof BUILTIN_PALETTE_KEYS)[number];

/** 内置间距封装档位键 */
export const SPACING_TOKEN_KEYS = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
export type ThemeSpacingTier = (typeof SPACING_TOKEN_KEYS)[number];

/** 内置圆角封装档位键 */
export const RADIUS_TOKEN_KEYS = ['none', 'sm', 'md', 'lg', 'full'] as const;
export type ThemeRadiusTier = (typeof RADIUS_TOKEN_KEYS)[number];

/** 内置描边线宽封装档位键 */
export const STROKE_TOKEN_KEYS = ['thin', 'normal', 'thick'] as const;
export type ThemeStrokeTier = (typeof STROKE_TOKEN_KEYS)[number];

/** 内置字体族键 */
export const FONT_FAMILY_TOKEN_KEYS = ['sans', 'serif', 'mono'] as const;
export type ThemeFontFamilyKey = (typeof FONT_FAMILY_TOKEN_KEYS)[number];

/** 内置投影档位键 */
export const SHADOW_TOKEN_KEYS = ['sm', 'md', 'lg', 'xl', '2xl'] as const;
export type ThemeShadowTier = (typeof SHADOW_TOKEN_KEYS)[number];

/** 全部 13 个内置颜色 Token 引用字面量列表 */
export const BUILTIN_COLOR_TOKEN_REFS = [
  '$color.foreground.primary',
  '$color.foreground.secondary',
  '$color.foreground.muted',
  '$color.foreground.subtle',
  '$color.background.base',
  '$color.background.surface',
  '$color.background.subtle',
  '$color.emphasis.primary',
  '$color.emphasis.secondary',
  '$color.emphasis.accent',
  '$color.status.success',
  '$color.status.warning',
  '$color.status.error',
] as const;

/** 全部 5 个内置间距 Token 引用字面量列表 */
export const SPACING_TOKEN_REFS = ['$spacing.xs', '$spacing.sm', '$spacing.md', '$spacing.lg', '$spacing.xl'] as const;

/** 全部 5 个内置圆角 Token 引用字面量列表 */
export const RADIUS_TOKEN_REFS = ['$radius.none', '$radius.sm', '$radius.md', '$radius.lg', '$radius.full'] as const;

/** 全部 3 个内置描边线宽 Token 引用字面量列表 */
export const STROKE_TOKEN_REFS = ['$stroke.thin', '$stroke.normal', '$stroke.thick'] as const;

/** 全部 3 个内置字体族 Token 引用字面量列表 */
export const FONT_FAMILY_TOKEN_REFS = ['$font.sans', '$font.serif', '$font.mono'] as const;

/** 全部 5 个内置投影档位 Token 引用字面量列表 */
export const SHADOW_TOKEN_REFS = ['$shadow.sm', '$shadow.md', '$shadow.lg', '$shadow.xl', '$shadow.2xl'] as const;

/** 内置颜色 Token 引用 */
export type BuiltinColorTokenRef = (typeof BUILTIN_COLOR_TOKEN_REFS)[number];

/** 自定义颜色 Token 引用（对应 `theme.tokens.color.custom`） */
export type CustomColorTokenRef = `$color.custom.${string}`;

/** 色板按非负整数索引引用（对应 `theme.tokens.palette.<name>[index]`） */
export type PaletteColorTokenRef = `$palette.${OpenString<ThemeBuiltinPaletteKey>}.${number}`;

/** 颜色域完整 Token 引用联合 */
export type ColorTokenRef = BuiltinColorTokenRef | CustomColorTokenRef | PaletteColorTokenRef;

/** 间距封装档位引用 */
export type SpacingTokenRef = (typeof SPACING_TOKEN_REFS)[number];

/** 圆角封装档位引用 */
export type RadiusTokenRef = (typeof RADIUS_TOKEN_REFS)[number];

/** 描边线宽封装档位引用 */
export type StrokeTokenRef = (typeof STROKE_TOKEN_REFS)[number];

/** 字体族引用 */
export type FontFamilyTokenRef = (typeof FONT_FAMILY_TOKEN_REFS)[number];

/** 投影档位引用 */
export type ShadowTokenRef = (typeof SHADOW_TOKEN_REFS)[number];

/** 静态 CSS 颜色字符串字面量联合（不含 `$` Token 引用与节点专用 `'contrast'`） */
export type PlainCssColorValue =
  | `#${string}`
  | `rgb(${string})`
  | `rgba(${string})`
  | `hsl(${string})`
  | `hsla(${string})`
  | `oklch(${string})`
  | `var(--${string})`
  | CssNamedColor
  | 'currentColor'
  | 'none'
  | 'transparent';

/** 可 JSON 序列化的 CSS 颜色字符串或颜色 Token 引用 */
export type CssColorValue = PlainCssColorValue | ColorTokenRef;

/** 普通字体族字符串（允许任意 CSS 字体栈；`$` 前缀拒绝由 `PlainFontFamilySchema` 在解析期强制执行） */
export type PlainFontFamilyValue = string & {};

/** 字体族字符串或字体族 Token 引用 */
export type FontFamilyValue = FontFamilyTokenRef | PlainFontFamilyValue;

/** 解析后的单档投影配置（与 `CanonicalDropShadow` 结构一致） */
export type ResolvedThemeShadow = Readonly<{
  /** 水平偏移量（用户坐标单位） */
  offsetX: number;
  /** 垂直偏移量（用户坐标单位，向下为正） */
  offsetY: number;
  /** 模糊半径（用户坐标单位）；省略表示无模糊 */
  blur?: number;
  /** 已物化的静态 CSS 投影颜色 */
  color: PlainCssColorValue;
  /** 投影不透明度乘子；省略表示 `1` */
  opacity?: number;
}>;

/** 解析完备后的只读语义颜色集合 */
export type ResolvedThemeColorTokens = Readonly<{
  /** 4 级对比度前景色（墨色） */
  foreground: Readonly<Record<ThemeForegroundColorKey, PlainCssColorValue>>;
  /** 3 级空间纵深背景色 */
  background: Readonly<Record<ThemeBackgroundColorKey, PlainCssColorValue>>;
  /** 主次强调色（主题色与辅助色） */
  emphasis: Readonly<Record<ThemeEmphasisColorKey, PlainCssColorValue>>;
  /** 状态语义色（成功、警告、错误） */
  status: Readonly<Record<ThemeStatusColorKey, PlainCssColorValue>>;
  /** 自定义语义颜色字典 */
  custom: Readonly<Record<string, PlainCssColorValue>>;
}>;

/** 解析完备后的只读具名色板集合 */
export type ResolvedThemePaletteTokens = Readonly<
  {
    /** 分类离散色板 */
    categorical: NonEmptyReadonlyArray<PlainCssColorValue>;
    /** 顺序渐变色板 */
    sequential: NonEmptyReadonlyArray<PlainCssColorValue>;
    /** 发散对比色板 */
    diverging: NonEmptyReadonlyArray<PlainCssColorValue>;
  } & Readonly<Record<string, NonEmptyReadonlyArray<PlainCssColorValue>>>
>;

/** 解析完备后的只读字体与排版基准集合 */
export type ResolvedThemeFontTokens = Readonly<{
  /** 无衬线字体族栈 */
  sans: string;
  /** 衬线字体族栈 */
  serif: string;
  /** 等宽字体族栈 */
  mono: string;
  /** 基准字号 Seed（用户坐标单位） */
  size: number;
  /** 默认行高倍率 */
  lineHeight: number;
}>;

/** 由单基准 `spacing` Seed 推导出的只读封装档位表 */
export type ResolvedSpacingScale = Readonly<{
  /** 基准间距 Seed */
  base: number;
  /** 超小间距档位（`base × 1`） */
  xs: number;
  /** 小间距档位（`base × 2`） */
  sm: number;
  /** 中等间距档位（`base × 3`） */
  md: number;
  /** 大间距档位（`base × 4`） */
  lg: number;
  /** 超大间距档位（`base × 6`） */
  xl: number;
}>;

/** 由单基准 `radius` Seed 推导出的只读封装档位表 */
export type ResolvedRadiusScale = Readonly<{
  /** 基准圆角 Seed */
  base: number;
  /** 直角档位（固定为 `0`） */
  none: 0;
  /** 小圆角档位（`base × 0.5`） */
  sm: number;
  /** 中圆角档位（`base × 1`） */
  md: number;
  /** 大圆角档位（`base × 1.5`） */
  lg: number;
  /** 胶囊/全圆角档位（`9999`） */
  full: number;
}>;

/** 由单基准 `stroke` Seed 推导出的只读封装档位表 */
export type ResolvedStrokeScale = Readonly<{
  /** 基准描边线宽 Seed */
  base: number;
  /** 细描边档位（`base × 0.5`） */
  thin: number;
  /** 常规描边档位（`base × 1`） */
  normal: number;
  /** 粗描边档位（`base × 1.5`） */
  thick: number;
}>;

/** 解析完备后的只读投影档位集合（`null` 表示显式关闭该档投影） */
export type ResolvedThemeShadowTokens = Readonly<Record<ThemeShadowTier, ResolvedThemeShadow | null>>;

/** 编译期全局唯一的完整只读解析态 Token 集 */
export type ResolvedThemeTokens = Readonly<{
  /** 语义颜色域 */
  color: ResolvedThemeColorTokens;
  /** 具名色板域 */
  palette: ResolvedThemePaletteTokens;
  /** 字体与基准排版标量域 */
  font: ResolvedThemeFontTokens;
  /** 间距封装档位域 */
  spacing: ResolvedSpacingScale;
  /** 圆角封装档位域 */
  radius: ResolvedRadiusScale;
  /** 描边线宽封装档位域 */
  stroke: ResolvedStrokeScale;
  /** 投影档位域 */
  shadow: ResolvedThemeShadowTokens;
}>;

/** 编译期间当前场景生效的完整只读主题 */
export type CanonicalTheme = Readonly<{
  /** 当前主题风格名称 */
  name?: ThemeName;
  /** 当前明暗模式 */
  mode: ThemeMode;
  /** 解析并展开档位后的完整只读 Token 集 */
  tokens: ResolvedThemeTokens;
}>;
