---
description: '文字测量既影响节点尺寸，也决定何时换行。'
keywords: 'IRTextBlock、IRFont、文本测量与字体尺寸、text、Node、emit、stacking、DOM、GroupPrim、rotate、layout.lines、transforms'
---

# 文本测量与字体尺寸

## 设计目的

文字测量既影响节点尺寸，也决定何时换行。若宿主各自解释字号和宽度，同一图会得到不同布局；因此先确定有效字号与换行上限，再进行测量和绘制。

## 决策

`IRTextBlock` 表达文字内容，`IRFont` 描述测量与绘制共用的字体设置。

带文字或旋转的节点中，形状与文字作为一组参与变换和堆叠；无旋转的纯几何不必为此增加一层分组。

文本自动折行的阈值是上限而非强制段落宽度：短文本不因给出上限而被撑满，长文本由共用测量和换行规则决定行数。

字号可以是数值、Web 预设或相对单位。em 相对继承的字号，数字使用绘图单位，rem 相对根字号（默认 16）；先解析到数值再测量和绘制，后端不应各自按浏览器默认值解释。

`TextBlockContent` 与 `TextFont` 共享 `textAlign`、`lineHeight`（默认 `1.2 * fontSize`）与 `maxTextWidth`；标签与引线采用乘性不透明度合成。`textWrap`（`'wrap' | 'nowrap'`）与 `textOverflow`（`{ mode: 'clip' | 'trim' | 'ellipsis', maxLines? }`）在字素簇（grapheme）边界执行截断，并在 `intrinsic: 'minimum'` 探测中支持收缩至零宽。

文本测量支持通过 `LayoutProps.measureText` 注入，Vanilla 在浏览器环境以 SSR 安全方式优先接入 Canvas 测量，Render SVG 持有显式 `defaultFontFamily`；无浏览器测量器时 `fallbackMeasurer` 按 ASCII/CJK 字素簇比例宽度与 `0.8 / 0.2` 基线比例估算。

## 历史记录

- Kernel v0.2：区分文本分组与按宽度上限折行（ADR-010、ADR-020）。
- Kernel v0.4：确定字号预设和相对单位的解析边界（ADR-034）。
- Kernel v0.5：确立浏览器 Canvas 优先文本测量与 `fallbackMeasurer` 字素比例估算，统一 `TextBlockContent` 排版模型并引入 `textWrap`/`textOverflow`（ADR-056、ADR-081、ADR-095、ADR-098）。
