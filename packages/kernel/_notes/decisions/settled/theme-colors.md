---
description: 主题通过 Scene 与 Scope 继承轻量选择器，各能力 owner 独立注册 ThemeDefinition，颜色与自动对比色在样式继承后于 Core 统一解析。
keywords: 'IRTheme、ThemeDefinition、CanonicalTheme、IRContextualColor、NodeTextColor、ThemeMode、defineTheme、resolveThemeRegistry、主题继承、上下文色、自动对比色'
---

# 主题继承、上下文颜色与对比色

## 设计目的

明暗模式与主题风格需要在场景和局部作用域内自然继承，但持久化 IR 不应携带整套扁平 token 字典，Core 也不应替上层领域包维护全局主题注册表。因此 IR 只保存轻量选择器，运行时由各 owner 各自解析，所有颜色派生统一在样式级联完成后执行。

## 决策

### 轻量主题选择器与开放注册

`IRTheme = { name?: ThemeName; mode?: ThemeMode }` 挂在 `IRScene.theme` 与 `IRScope.theme` 上，`name` 与 `mode`（`'light' | 'dark'`）按字段独立继承，缺省 `mode` 为 `'light'`、缺省 `name` 为匿名默认基线；不设 `resetTheme`，不持久化 token 袋。

运行时定义统一命名为 `ThemeDefinition` / `XxxThemeDefinition`、`defineTheme` / `defineXxxTheme` 与 `resolveThemeRegistry`，从不进入持久化 IR。已发布包默认只内置明暗模式感知的匿名基线；命名主题由调用方按需注册，任意消费 owner 遇到未注册的命名主题须立即报错，不静默回退。

Core 解析出冻结的 `CanonicalTheme`（含 `CoreSemanticColors` 与分类调色板 `categoricalColorAt`）供当前编译与 Composite 消费；Scene 与渲染后端保持主题无关。上层领域包的主题与作者默认配置共享同一套稀疏 Source 同构片段（`xxxDefaults`），与条件选择规则分离，且明暗切换不得改变数据、拓扑或布局方向。

### 上下文颜色与自动对比色

`IRContextualColor = CssColorValue | number` 允许在非主色通道使用 `[0, 1]` 数值权重；在 Theme、Scope 与实例样式级联完成后，Core 调用 Foundation 的 `compositeOpaqueColor` 以当前有效主色 `color` 与模式底色（`light` 白、`dark` 黑）合成不透明 `#rrggbb` 写入最终产物。数值上下文色独立于透明度，不改变 `currentColor` 或 `contrast`；缺失有效主色或主色为动态 CSS 颜色时在对应字段路径显式报错。

`NodeTextColor.Contrast = 'contrast'` 仅作用于 `Node.textColor`（可经 Scope 节点默认继承，不进入 `IRPaint`、Scene 或 Path 标签）。Core 在样式级联后仅对静态不透明填充按 WCAG 相对亮度选择 `#000000` 或 `#ffffff`（相等取黑）；遇半透明、动态颜色、渐变或图案填充时每个节点发出一次 `TEXT_AUTO_CONTRAST_UNRESOLVED` 告警并回退到 `'currentColor'`。

## 历史记录

- Kernel v0.5：建立 Scene/Scope 主题继承、开放 `ThemeDefinition` 与 Source 同构默认片段协议，引入 `[0, 1]` 上下文颜色与 WCAG 自动对比色，并统一 `name`/`mode` 与 `ThemeDefinition` 命名（ADR-004、ADR-018、ADR-022、ADR-024、ADR-032、ADR-037、ADR-069）。
