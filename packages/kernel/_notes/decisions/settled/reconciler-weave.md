---
description: Core 提供无状态单元素原子阶段，Reconciler 独占会话调度、Weave 增量复用、两阶段原子提交与增量 SceneOutputPatch 生成。
keywords: 'SceneReconciler、WeaveManager、WeaveBatch、WeaveTransaction、ReconcilerCommitTarget、SceneCommit、SceneOutputPatch、CompileResult、ReconcilerMode、增量编译'
---

# 编译协调、Weave 增量与事务提交

## 设计目的

图形语义、单次完整遍历、跨版本增量复用和宿主绘制各有不同的生命周期。撤除通用 `@retikz/runtime` 后，Core 保持无状态纯绘图语义，Reconciler 独立承担执行编排、Weave 状态隔离、依赖传播与场景补丁提交，使静态出图与高频交互更新复用同一套绘图计算。

## 决策

### Core 与 Reconciler 的单向边界

`@retikz/reconciler` 单向依赖 `@retikz/core`、`@retikz/foundation` 与实际使用的 `@retikz/math`；Core 不依赖 Reconciler，不持有跨版本状态或编译追踪。

Core 导出无状态的单元素解析、布局与编译原子阶段（`resolve*`、`measureNodeBody`、`layoutNodeBody`、`layoutPath`、`compile*`）及只读中间产物（`Canonical*`、`Prepared*`、`Compiled*`）；`Canonical*` 保持语义分组，layout 与 paint 仅描述变更影响与阶段复用，不把 IR 或 Scene 拆成平行桶。

### 统一会话入口与双驱动独立

`SceneReconciler`（`mount`、`replace`、`update`、`updateTarget`、`read`、`diagnostics`、`dispose`）是底层唯一的公开编译协调入口，支持 `ReconcilerMode.Full`（默认，静态编译不保留跨次缓存）与 `ReconcilerMode.Incremental`（Weave 增量模式）。全量驱动与 Weave 驱动独立运行，共享 Core 原子阶段与输出组装语义，不靠全量路径回填 Weave 缓存。

常规编译产物收敛为 `CompileResult = { scene, artifacts? }`；来源追踪（`CompileProvenanceSnapshot`）与领域产物（`CompositeArtifact`）分别受 `ExecuteOptions.shouldCaptureProvenance` 与 `shouldCaptureArtifacts` 显式开关控制（默认均为 `false`），旧编译观察者、`nodeLayouts`、空间句柄与 `@retikz/inspect` 已彻底退役。

### Weave 节点模型、批次编辑与依赖调度

Weave 以统一 `WeaveNode` 体系分离声明树（`parent`、`children`、局部命名空间 `ids`）与对称计算依赖边（`dependencies` / `consumers`），节点以不可变身份承载 `current` 与写时复制 `pending` 双状态（`WeaveTransaction`），单棵树同一时刻仅允许一个活跃候选事务。

局部变更通过有序 `WeaveBatch`（`insert`、`update`、`remove`，按 `scopeId`、`id` 或 `child` 索引定位）提交；按序变更候选结构并合并失效标记后，由同步就绪队列沿 `Compiled*` / `Prepared*` 槽位按阶段（Scope 上下文 → 叶子布局 → Scope 包络 → Path）重算，并在下游实际读取的语义产物未变时止停传播。命名/结构变更会重新核对受影响作用域的可见性与先前未命中引用。

增量状态按独立事实与派生状态划分为 `eager`（提交必需）、`deferred`（提交后非阻塞预热，不推进版本、不发补丁/诊断，在 `replace`/`dispose` 时中止）与 `lazy`（首次消费计算）。

### 两阶段原子提交与 SceneOutputPatch

Reconciler 可脱离 DOM/Render 独立运行，也可接入单个可选 `ReconcilerCommitTarget`（`prepare` → `commit`/`rollback`/`dispose`）执行同步两阶段原子提交：计算与目标准备全成功才推进 `current` 与 `revision`，失败则双边回滚（回滚失败进入 broken 态，仅可读取诊断与释放），诊断与通知均在提交后派发。

Reconciler 直接由受影响的编译产物生成 `SceneCommit`（首帧/替换发 `snapshot`，增量更新发 `patch`，含 `SceneOutputPatch` 的 `insert`/`remove`/`move`/`update` 与 `SceneRootPatch`），不再由 Render 通过整帧 diff 推导补丁。

## 历史记录

- Kernel v0.5：移除 `@retikz/runtime` 与 `@retikz/inspect`，抽离 `@retikz/reconciler`，建立 Core 原子阶段、Weave 节点双状态隔离、批次更新、就绪依赖队列、三类状态准备、按需产物捕获与 `SceneCommit`/`SceneOutputPatch` 两阶段提交协议（ADR-011、ADR-012、ADR-013、ADR-016、ADR-050、ADR-055、ADR-058、ADR-059、ADR-060、ADR-061、ADR-062、ADR-063、ADR-064、ADR-065、ADR-077、ADR-078、ADR-080、ADR-082、ADR-084、ADR-086、ADR-090、ADR-092、ADR-093、ADR-094、ADR-100）。
