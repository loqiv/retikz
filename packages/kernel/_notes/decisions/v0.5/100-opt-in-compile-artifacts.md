---
description: 将 Reconciler 复合组件产物收集改为 ExecuteOptions.shouldCaptureArtifacts 按需开启，默认关闭并省略 CompileResult.artifacts
keywords: ExecuteOptions、shouldCaptureArtifacts、CompileResult、CompositeArtifact、onArtifacts、Reconciler、按需产物收集
---

# ADR-100：按需开启 Composite Artifacts 收集

- 状态：Accepted
- 决策日期：2026-12-14
- 关联：[roadmap](../../roadmaps/v0.5.md) · [077](./077-compile-output-contract.md) · [090](./090-remove-inspect.md) · [绘图完备性](../../architecture/core-drawing-complete.md)

## 背景与目标

[ADR-077](./077-compile-output-contract.md) 将普通编译输出收敛为 `Scene` 与 Composite 领域产物，并默认在每次完整编译时收集全部复合组件返回的 `artifact`。在实际布局与嵌套场景中，绝大多数只渲染图形的调用方并不读取 `CompileResult.artifacts`，但 Reconciler 仍需对每个复合组件产物执行 JSON 深拷贝与递归冻结、试算事务记录、重放重映射以及最终逻辑树排序。

目标是在保持复合组件内部协议与绘图结果不变的前提下，将产物收集改为按需开启，使普通绘图默认免除产物快照与排序开销，同时为需要消费领域产物的宿主和领域包保留清晰、显式且一致的公开契约。

## 决策：由 `ExecuteOptions.shouldCaptureArtifacts` 显式控制产物收集

在 `ExecuteOptions` 中新增与 `shouldCaptureProvenance` 对称的按需开关 `shouldCaptureArtifacts?: boolean`，默认不开启（`false`）。关闭时 `CompileResult` 省略 `artifacts` 属性，Reconciler 在执行阶段跳过产物收集、JSON 快照与冻结、重放产物重映射及产物排序。

理由：

1. **主要开销集中在 Reconciler 快照与排序层**：复合组件自身的布局求解与领域结构构造占总编译耗时比例极低，开关留在 `ExecuteOptions` 即可消除绝大部分额外成本，无需污染 `CompositeCompileContext` 或改动 Tier 2 复合组件回调契约。
2. **与 `shouldCaptureProvenance` 语义对称**：可选编译副产物均通过 `ExecuteOptions` 显式开启、默认省略对应输出属性，避免不同副产物各自发明独立配置入口。
3. **宿主不隐式改写执行开关**：React `<Layout>` 不因传入 `onArtifacts` 或 `onCompileResult` 而自动开启 `shouldCaptureArtifacts`，确保执行成本对调用方显式可见、React 与 Vanilla 遵循同一契约。
4. **强依赖产物的上层领域入口显式声明**：如 Table 系列需要从根产物提取布局清单时，在对应入口或按调用方选项显式传入 `shouldCaptureArtifacts: true`，不依赖底层默认开启。

## 基础数据结构与公开契约

```ts
export type ExecuteOptions = Readonly<{
  /** 是否收集编译来源信息，默认不收集 */
  shouldCaptureProvenance?: boolean;
  /** 是否收集复合组件产物，默认不收集 */
  shouldCaptureArtifacts?: boolean;
}>;

export type CompileResult<TCompositeArtifact extends CompositeArtifact = CompositeArtifact> = Readonly<{
  /** 可由渲染器直接消费的完整场景 */
  scene: Scene;
  /** 按需收集的复合组件产物；仅当 `shouldCaptureArtifacts: true` 时提供，默认省略 */
  artifacts?: ReadonlyArray<TCompositeArtifact>;
}>;
```

与 [ADR-077](./077-compile-output-contract.md) 的契约差异：

- `ExecuteOptions` 新增 `shouldCaptureArtifacts?: boolean`（可选，默认 `false`）。`SceneReconcilerOptions` 及透传 `reconciler` 选项的 Vanilla / React 宿主入口自动继承该字段。
- `CompileResult.artifacts` 由必选 `ReadonlyArray<TCompositeArtifact>` 变更为可选 `ReadonlyArray<TCompositeArtifact> | undefined`；未开启 `shouldCaptureArtifacts` 时结果对象省略 `artifacts` 键，开启时返回冻结数组（无产物时为冻结空数组 `[]`）。
- React `<Layout>` 的 `onArtifacts` 保持既有签名，不自动开启 `shouldCaptureArtifacts`；调用方通过 `reconciler={{ shouldCaptureArtifacts: true }}` 显式开启。
- Table 领域入口按需透传开关：
  - `@retikz/table` 的 `compileTable` 始终显式开启 `shouldCaptureArtifacts: true`，其返回类型 `CompileTableResult` 保证必选的冻结 `artifacts` 数组与根 `manifest`。
  - `@retikz/table-vanilla` 的异步渲染入口仅在调用方传入 `artifacts: true` 时显式开启 `shouldCaptureArtifacts: true`；同步 `renderTable` 通过 `compileTable` 执行单次编译。
  - `@retikz/table-react` 的表格组件仅在调用方提供 `onManifest` 回调时显式开启 `shouldCaptureArtifacts: true`。

## 行为、失败语义与兼容性

- **默认行为**：
  - `shouldCaptureArtifacts` 缺省或为 `false` 时，`CompileResult` 不包含 `artifacts` 属性（`'artifacts' in result === false` 且 `result.artifacts === undefined`）。
  - 复合组件回调本身及基于组件内部状态绘制的图元（如 Layout 辅助框 `guides`）不受 `shouldCaptureArtifacts` 影响。
  - `shouldCaptureArtifacts: true` 时保留 [ADR-077](./077-compile-output-contract.md) 的全部语义：深拷贝并递归冻结 JSON 值、丢弃试算候选不泄漏、重放时重算 `occurrence`、`paintOnly` 子树跳过、按最终逻辑树 preorder 排序交付；无产物时返回冻结空数组 `[]`。
- **失败与诊断**：
  - 当 `shouldCaptureArtifacts !== true` 时，Reconciler 跳过对返回 `artifact` 的 `artifactSchema` 声明检查与 JSON 深拷贝冻结校验；该检查与 fail-loud 抛错仅在 `shouldCaptureArtifacts: true` 实际收集产物时执行。
  - 其他绘图编译错误、诊断与试算恢复语义保持不变。
- **兼容性 / breaking**：
  - 本变更属于 `v0.5` 预发布期的公开契约收窄：`CompileResult.artifacts` 变为可选且默认省略；依赖读取 `result.artifacts` 或 `<Layout onArtifacts>` 的消费方必须显式传入 `shouldCaptureArtifacts: true`。不提供旧默认兼容层或自动探测开关。
- **React / Vanilla 等价性**：
  - React 与 Vanilla 共用同一 `ExecuteOptions.shouldCaptureArtifacts` 契约，均通过 `reconciler` 执行选项显式开启、默认关闭并省略 `result.artifacts`。
  - React `<Layout>` 在未开启 `shouldCaptureArtifacts` 时，`onArtifacts` 永不触发；`onCompileResult` 仍正常触发并收到不含 `artifacts` 属性的 `CompileResult`。动态将 `reconciler` 切换为 `{ shouldCaptureArtifacts: true }` 时，会话按既有执行选项变更机制重建并交付产物。
