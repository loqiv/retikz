---
description: 在 CompositeCompileContext 暴露只读 shouldCaptureArtifacts 布尔标志，使复合组件在未收集产物或位于 paintOnly 作用域时按需跳过产物构造
keywords: CompositeCompileContext、shouldCaptureArtifacts、CompositeArtifact、Reconciler、paintOnly、按需产物构造
---

# ADR-101：向 CompositeCompileContext 暴露 shouldCaptureArtifacts 信号

- 状态：Accepted
- 决策日期：2026-12-14
- 关联：[roadmap](../../roadmaps/v0.5.md) · [077](./077-compile-output-contract.md) · [100](./100-opt-in-compile-artifacts.md) · [绘图完备性](../../architecture/core-drawing-complete.md)

## 背景与目标

[ADR-100](./100-opt-in-compile-artifacts.md) 在 `ExecuteOptions` 中引入了默认关闭的 `shouldCaptureArtifacts?: boolean`，在 Reconciler 层跳过了产物快照、深拷贝冻结、重放重映射与排序。但由于复合组件回调无法感知当前是否需要交付对外产物，声明了 `artifactSchema` 的领域复合组件（`@retikz/layout` 四类布局、`@retikz/standard` `Legend`、`@retikz/diagram` `Branch`/`Flow`、`@retikz/table` `Table`）在 `shouldCaptureArtifacts: false` 以及 `paintOnly` 子树和父级 `layoutChild` 试算期间仍会无条件构造完整的领域产物对象树（其中 `Table` 布局清单与复杂布局/流程图的产物构造开销显著）。

目标是在保持 `CompileResult.artifacts` 与 `CompositeCompileResult.artifact` 纯数据契约不变的前提下，向复合组件回调暴露当前是否会收集产物的只读信号，使所有带产物的复合组件能够彻底跳过不必要的产物与中间结构构造，同时不影响组件内部的自消费路径（例如 Layout 调试辅助线 `guides`）。

## 决策：在 `CompositeCompileContext` 暴露只读 `shouldCaptureArtifacts: boolean`

在 `CompositeCompileContext` 新增只读属性 `shouldCaptureArtifacts: boolean`，由 Reconciler 按当前执行选项与发布语义精确注入 `runtime.context.shouldCaptureArtifacts && !frame.context.paintOnly`。所有声明 `artifactSchema` 的官方复合组件在 `context.shouldCaptureArtifacts === false`（且无内部自消费需求，如 Layout 可视 `guides`）时跳过产物构造并省略返回结果中的 `artifact` 字段。

理由：

1. **彻底消除前置与中间构造开销**：相比在 `CompositeCompileResult.artifact` 引入懒求值闭包（`() => TArtifact`），布尔信号能让组件在循环与放置阶段直接跳过辅助数组、索引 Map、排序与 `Object.freeze` 分配，且不引入闭包分配或将异常推迟到 Reconciler 快照阶段。
2. **与 `canPatch` 契约对称且保持纯数据返回**：`CompositeCompileContext` 已通过只读 `canPatch: boolean` 向组件传达当前调用的运行时能力；`shouldCaptureArtifacts: boolean` 采用同一范式，`CompositeCompileResult.artifact` 继续保持纯 JSON 数据类型。
3. **与 Layout 调试辅助线解耦且只构造一次**：`@retikz/layout` 仅在 `context.shouldCaptureArtifacts || hasLayoutGuides(context)` 时构造一次产物；只开 `guides` 时构造产物用于绘制辅助线但不依赖外部收集，两者均关时完全跳过。
4. **不破坏增量编译一致性**：`shouldCaptureArtifacts` 属于 `ExecuteOptions`，变更即重建 Reconciler 会话，单次会话内对同一节点恒定；`paintOnly` 作用域与常规作用域本身处于不同帧上下文，不会引起缓存串扰。

## 基础数据结构与公开契约

```ts
export type CompositeCompileContext = CompositeRuntimeInputContext &
  Readonly<{
    /** 本轮允许相对已提交输出返回 patches */
    canPatch: boolean;
    /** 当前编译是否会收集本组件返回的领域产物（`ExecuteOptions.shouldCaptureArtifacts` 开启且不在 `paintOnly` 作用域内时为 `true`） */
    shouldCaptureArtifacts: boolean;
    // ...其余既有能力保持不变
  }>;
```

联动契约收窄：

- `@retikz/layout`：`PlacedLayoutChild.baseArtifact` 调整为可选 `LayoutArtifactItemBase | undefined`，`placeLayoutChild` 仅在 `input.context.shouldCaptureArtifacts === true` 时构造 `baseArtifact`。
- `@retikz/layout` 四个布局容器（`overlay`、`flex`、`grid`、`track`）：仅在 `context.shouldCaptureArtifacts` 为真或当前节点/继承上下文启用了可视 `guides` 时构造布局产物；`alignmentGuides` 属于布局对齐协议输出，不受 `shouldCaptureArtifacts` 影响。
- `@retikz/standard`（`Legend`）、`@retikz/diagram`（`Branch`、`Flow`）、`@retikz/table`（`Table`）：仅在 `context.shouldCaptureArtifacts === true` 时构造并返回对应领域产物；为 `false` 时省略 `artifact` 字段并跳过仅服务产物的中间汇总计算。

## 行为、失败语义与兼容性

- **默认行为**：
  - `ExecuteOptions.shouldCaptureArtifacts` 缺省或为 `false` 时，复合组件收到的 `context.shouldCaptureArtifacts` 为 `false`；派生上下文（`withScope` / `withTheme`）原样继承该值。
  - `ExecuteOptions.shouldCaptureArtifacts === true` 时，普通作用域内复合组件收到的 `context.shouldCaptureArtifacts` 为 `true`，`paintOnly` 作用域内收到的 `context.shouldCaptureArtifacts` 为 `false`。
  - 开启 `shouldCaptureArtifacts: true` 时的场景图元、布局边界、`alignmentGuides` 与 `CompileResult.artifacts` 与变更前完全一致；关闭时场景图元、布局边界、`alignmentGuides` 与可视 `guides` 渲染结果与开启时完全一致。
- **失败与诊断**：
  - 当组件在 `context.shouldCaptureArtifacts === false` 时仍主动返回 `artifact`，Reconciler 继续沿用 [ADR-100](./100-opt-in-compile-artifacts.md) 语义直接忽略，不抛错；在 `context.shouldCaptureArtifacts === true` 时保持既有的 `artifactSchema` 存在性与 JSON 快照冻结 fail-loud 校验。
- **兼容性 / breaking**：
  - 属于 `v0.5` 预发布期跨包契约演进：`CompositeCompileContext` 新增必选只读字段 `shouldCaptureArtifacts: boolean`（仅直接手写 mock `CompositeCompileContext` 的宿主/基准需补充该字段）；`@retikz/layout` 的 `PlacedLayoutChild.baseArtifact` 变为可选。不保留旧字段别名或隐式回退。
- **React / Vanilla 等价性**：
  - React 与 Vanilla 共用同一 Reconciler 与 `CompositeCompileContext` 契约，不新增框架侧特化逻辑。
