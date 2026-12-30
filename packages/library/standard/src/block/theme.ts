import type { CanonicalTheme, CssColorValue, PlainCssColorValue } from '@retikz/core';
import { categoricalColorAt } from '@retikz/core';

/** 从当前 Core 主题派生 Block 默认强调色（分类色板首色）与弱化文本色（弱化前景色） */
export const resolveBlockThemeColors = (
  theme: CanonicalTheme,
): Readonly<{ accentColor: PlainCssColorValue; mutedTextColor: PlainCssColorValue }> => ({
  accentColor: categoricalColorAt(theme.tokens.palette.categorical, 0),
  mutedTextColor: theme.tokens.color.foreground.muted,
});

/** 生成 `blockHeader` 前后缀装饰容器的外观与默认节点样式：`prefix` 用 8px 圆角和 14px 字号，`suffix` 用 4px 圆角、12px 字号和内边距，均以 12% 主题色填充并继承主题色文字 */
export const blockAffixAppearance = (color: CssColorValue, slot: 'prefix' | 'suffix') => ({
  cornerRadius: slot === 'suffix' ? 4 : 8,
  background: { fill: color, opacity: { fill: 0.12 } },
  defaults: {
    node: {
      ...(slot === 'suffix' ? { layout: { padding: { top: 2, right: 4, bottom: 2, left: 4 } } } : {}),
      style: {
        font: { size: slot === 'suffix' ? 12 : 14 },
        textColor: color,
        fill: 'none' as const,
        stroke: 'none' as const,
      },
    },
  },
});
