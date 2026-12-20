---
description: Core 持久化 Source IR 按稳定关注点做浅层语义分组，并以可复用原子 Schema 为单一真源供上层组合，不保留扁平与分组双轨。
keywords: 'IRNodeStyle、IRNodeLayout、IRPathStyle、IRScopeDefaults、NodeStyleSchema、NodeLayoutSchema、PathStyleSchema、LayoutProps.rootScope、语义分组、原子契约'
---

# Source IR 语义分组与原子契约

## 设计目的

随着描边、透明度、文字排版、主题与布局选项增加，将所有字段平铺在元素顶层会导致跨层继承和上层复用困难。通过浅层语义分组和原子值/片段 Schema，让 Core 与上层 Tier 2 共享同一真源并消除平铺/分组双轨。

## 决策

### 浅层语义分组与字段级继承

Kernel 持久化 Source IR 将外观与排版收归稳定关注点分组（`style`、`layout`、`theme`、`defaults`），同时将元素身份（`type`、`kind`、`id`、`key`）、主几何（`position`、`shape`、`boundary`、`cornerRadius`、`rotate`、`scale`、`children`）、内容与装饰（`text`、`label`、`marks`）以及实例元数据（`meta`、`animations`、`zIndex`）保留在顶层。

`NodeStyleSchema`、`NodeLayoutSchema`、`PathStyleSchema` 与 `ScopeDefaultsSchema` 均为严格闭合对象且是唯一合法 Source 形态，不保留旧平铺字段兼容。分组仅是字段命名空间：组内字段独立继承与覆盖，空分组表示无覆盖；复合叶值（`paint`、`shadow`、`spacing`、`scale`、数组与判别联合）保持整叶替换，`font` 按字段合并。

React `LayoutProps.rootScope` 将隐式根 Scope 默认配置与 DOM CSS `LayoutProps.style` 隔离，空配置不产生多余 Scope 包装。

### 原子 Schema 复用边界

Core 导出可独立复用的原子值与片段 Schema（字体、描边、虚线、透明度、路径几何/装饰片段等），完整元素 Schema 直接组合同一实例。Tier 2 / Tier 3 包按领域语义组合或收窄这些原子契约，而非从整块 `PathSchema` 反复 `pick`/`omit`；Schema 放行的字段必须在编译管线中真实消费，避免静默丢弃。

## 历史记录

- Kernel v0.5：确立 Core 原子值/片段 Schema 复用边界与浅层语义分组（`style`/`layout`/`theme`/`defaults`）及 React `Layout.rootScope`（ADR-019、ADR-036；默认值通道与字体合并粒度随后由 ADR-067 细化）。
