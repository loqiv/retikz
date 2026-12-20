---
description: '领域组件既要保留自身语义，又要和普通图元共享父级布局与编译环境。'
keywords: 'IRComposite、CompositeDefinition、领域组合与嵌入、compile、Tier、lowering、JSX、authoring、expand、cache、Layout'
---

# 领域组合与嵌入

## 设计目的

领域组件既要保留自身语义，又要和普通图元共享父级布局与编译环境。决定由谁解释领域声明，是为了避免 React、Vanilla 和各后端分别展开同一组件。

## 决策

`IRComposite` 保存领域声明，`CompositeDefinition` 描述编译时如何消费该声明。

Tier 2 组件保留可序列化的领域声明，由注册的 Composite Definition 消费；React、Vanilla 和 renderer 不各自实现一套领域降解。

作者声明、编译上下文和缓存是不同职责；支持组件嵌入不等于向作者承诺某种展开缓存。

Tier 2 可贡献领域 IR、定义与所需资源，嵌入 Layout 后与其它图形在同一上下文中编译。adapter 负责表达作者意图，不直接输出另一套 Scene。

识别嵌入式组件不能通过直接调用组件或执行其 hooks 完成。按声明顺序收集贡献，合并及冲突由所属能力解释；IR 保持可序列化，运行时输入单独传递。

`CompositeDefinition` 采用确定性三阶段模型（`prepare` / `layout` / `compose`），替代早期的单阶段 `lower` 与两阶段草案：

- **`prepare`**：通过 `CompositeChildHandle`（`getOrCreateChild`）绑定子元素、解析输入与提供组合上下文。
- **`layout`**：以双轴 `LayoutProposal` 与可恢复探测 `LayoutChildProbe` / `LayoutChildFailure`（`raise`）驱动布局协商，提供 `LayoutAlignmentGuide` 与可延续的 `LayoutChildHandle`（`tryMeasureChild`、`tryLayoutChild`、`placeChild`、`getSlotSize`、`getAllocationBounds`、`getAlignmentGuides`、`tryMeasureVisualBounds`），并通过 `getOrCreateLayoutFact`、类型化投影（`createLayoutProjection` / `getChildProjection`）和 `resolvePathTargets(layout, query)` 支持跨子域布局复用与路径端点解析。
- **`compose`**：按已摆放几何输出最终子节点与容器属性（`ScopePropertiesSchema` / `createScope`），并通过 `shouldCaptureArtifacts` 与冻结的 `CompositeArtifact` 暴露只读编译产物。

组合上下文与运行时输入通过 `CompositeInputBindings`、`CompositeRuntimeInputContext` 与类型安全键 `CompositeContextKey`（`provideContext` / `readContext`）传递；增量更新支持组件级 `memo`、兄弟键控 `keyed` 及可补丁输出 `canPatch` / `CompositeOutputPatch`。同时提供无宿主纯布局计算器（`calculateFlexLayout`、`calculateGridLayout`、`layoutItemPlacementsKey`、`calculateSurfaceContentProposal`、`layoutSurfaceFrame`）供各层共享。

## 历史记录

- Kernel v0.3：区分领域声明、共享编译上下文和缓存责任（ADR-006、ADR-007）。
- Kernel v0.4：确立领域子树与布局共享编译环境（ADR-004）。
- Kernel v0.5：演进并定型三阶段 `CompositeDefinition`（`prepare`/`layout`/`compose`）、双轴协商与类型化布局投影、组合上下文与输入绑定、增量 `memo`/`keyed`/`CompositeOutputPatch` 及纯 Flex/Grid/Surface 计算器（ADR-007、ADR-009、ADR-015、ADR-017、ADR-020、ADR-028、ADR-048、ADR-052、ADR-053、ADR-054、ADR-089、ADR-091、ADR-097、ADR-101、ADR-102、ADR-103）。
