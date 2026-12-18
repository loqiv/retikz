/** Block 外壳未指定 `color` 时使用的默认主题强调色，用于头部前后缀装饰的背景与文字着色 */
export const DEFAULT_BLOCK_COLOR = '#2563eb';

/** 生成 `blockHeader` 前后缀装饰容器的外观与默认节点样式：`prefix` 用 8px 圆角和 14px 字号，`suffix` 用 4px 圆角、12px 字号和内边距，均以 12% 主题色填充并继承主题色文字 */
export const blockAffixAppearance = (color: string, slot: 'prefix' | 'suffix') => ({
  cornerRadius: slot === 'suffix' ? 4 : 8,
  background: { fill: color, opacity: { fill: 0.12 } },
  defaults: {
    node: {
      ...(slot === 'suffix' ? { layout: { padding: { top: 2, right: 4, bottom: 2, left: 4 } } } : {}),
      style: { font: { size: slot === 'suffix' ? 12 : 14 }, textColor: color, stroke: 'none' },
    },
  },
});
