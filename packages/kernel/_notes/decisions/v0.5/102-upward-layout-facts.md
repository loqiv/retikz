---
description: 父组件直接消费子布局结果；单轴自然尺寸查询可同时返回已求得的最小贡献，避免嵌套布局为同一事实再次进入子树。
keywords: 布局测量、尺寸回传、LayoutContribution、intrinsicMinimum、LayoutProposal、LayoutChildResult、measureChild、layoutChild、Composite、replay
---

# ADR-102：子布局向上返回已求得的尺寸

- 状态：Proposed
- 提案日期：2026-12-16
- 关联：[Kernel v0.5](../../roadmaps/v0.5.md) · [绘图完备性](../../architecture/core-drawing-complete.md) · [编译职责](./080-unified-reconciler-compilation.md) · [Layout ADR-007](../../../../library/_notes/decisions/layout/v0.1/007-nested-measurement.md)
- 细化 [ADR-053](./053-layout-measurement-reuse.md) 的单轴贡献返回契约；沿用 [ADR-017](./017-layout-proposal-probe-contract.md) 的双轴提案、[ADR-054](./054-geometry-query-reuse.md) 的几何查询与 [ADR-097](./097-composite-subtree-context.md) 的上下文依赖。

## 背景与目标

父组件需要的是子项在具体约束下的尺寸，不是一次测量动作。若子项已经按最终约束完成布局，父项可以读出槽位，累计间距和内边距，然后决定位置。改变位置不需要从文字开始重新排版。

但并非所有容器都能提前决定最终约束。例如父项需要子项的自然高度和可收缩下限。子项为了求自然高度，可能已经算出了最小高度。现有单轴贡献只能返回其中一个数，父项仍须提出第二个问题。两次提案不同，完全匹配的测量缓存不能补回第一次没有传出的结果。

目标是让一次求值中已经成立的尺寸逐层向上传递。既不强制整棵树自底向上预量，也不把所有测量升级为完整布局。

## 决策：优先读取已有结果，只查询缺失的贡献

**最终约束已定时，直接布局。** 父项通过 `layoutChild` 取得直接子项的 `LayoutChildResult`。分配空间读 `slotSize`，真实占用读 `allocationBounds`，绘制包络读 `visualBounds`，对齐读所需的 `alignmentGuides`。父项按自己的规则汇总并返回自身结果，不向祖先暴露后代的布局句柄。只发生放置平移或重放外壳裁剪时，不为重新取得这些尺寸再发测量。完整结果仍只在原回调内重放一次。

**分配依赖内容时，向上返回已求得的贡献。** 如果父项确定同时需要同轴自然值和最小值，并且求值次序不影响必要的失败选择，可以先问自然值。子项若已得到相同条件下的最小值，可以随结果一并返回。父项直接读取两个值；没有第二个值时，才按实际需要单独查询最小值。只需要最小值时仍直接问最小值，不绕道求自然值。

**包装层只做自己的计算。** 例如父级给定宽度 120，面板左右内边距各 10、上下各 4，内容横向拉伸。面板按宽度 100 查询自然高度，子项返回自然高度 36 和最小高度 18。若面板没有其他尺寸限制，且两种高度提案均对应相同的内容宽度，则面板向上返回 44 和 26。祖先需要这两个数时不再进入面板。若宽度变为 80，原结果不能回答新宽度下的换行高度。

这三个场景分别对应读取已有布局、查询必要尺寸、归纳自身尺寸，不是必须遍历三遍的固定流程。Core 定义结果的含义，Reconciler 负责校验、投影、依赖记录、试算和重放；Layout 决定哪些量参与分配，Standard 等组件决定自己的包装和组合规则。Kernel 不识别 Flex、Grid、Block 或任何特定子项类型。

## 基础数据结构与公开契约

`@retikz/core` 的 `CompositeContributionResult` 和 `LayoutMeasurementProbe` 成功分支各增加同一个可选只读字段 `intrinsicMinimum?: number`，分别用于声明和读取。它以所求轴的布局单位表示**绝对尺寸**，不是差值、比例或作者配置的下限。缺省表示没有提供该事实，零是有效尺寸。双轴结果和失败分支禁止携带该字段。

```ts
export type CompositeContributionResult = Readonly<
  { kind: 'contribution' } & (
    | { contribution: LayoutContribution; intrinsicMinimum?: never }
    | { contribution: Extract<LayoutContribution, { axis: 'x' | 'y' }>; intrinsicMinimum: number }
  )
>;

export type LayoutMeasurementProbe =
  | Readonly<{ kind: 'resolved'; result: LayoutContribution; intrinsicMinimum?: never }>
  | Readonly<{
      kind: 'resolved';
      result: Extract<LayoutContribution, { axis: 'x' | 'y' }>;
      intrinsicMinimum: number;
    }>
  | Readonly<{ kind: 'failed'; failure: LayoutChildFailure; intrinsicMinimum?: never }>;
```

`LayoutContribution` 保持不变。附加值放在返回对象上，而不是塞进主尺寸：现有包装层直接转发 `probe.result` 或修改其中的宽高时，不会无意间把未经变换的子项下限声明成自己的下限。要继续向上传递，包装层必须明确给出自己的值。

组件返回的 `contribution` 仍是分配尺寸，执行器返回的 `result` 仍是按提案投影的槽位尺寸。附加值按最小固有提案投影，该轴不做区间裁剪。现有 `CompositeCompileContext.measureChild`、`layoutChild`、`replay` 的签名不变。不新增查询模式、注册入口、作者选项、持久化 IR 或 Scene 字段。

### 附加尺寸何时成立

设请求轴为 A，完整提案为 P。只有 A 为 `x` 或 `y` 且 P 在 A 上为 `intrinsic.natural` 时，才允许返回附加尺寸。令 P′ 只把 A 上的模式改为 `intrinsic.minimum`，另一轴提案保持原样。

- 提供者承诺：同一子项、输入、绑定和有效环境下，按 P′ 单独查询 A 会成功，且结果等于附加尺寸。主结果仍精确回答 P。两者各自应用组件尺寸策略，不从数值大小推断等价，不要求两者相等。
- 返回附加尺寸不允许引入原请求不需要的额外子树试算。求值依赖不全、另一轴约束会改变、最小值可能失败或无法证明等价时，省略该字段。不得用自然值、零或某个后代的尺寸占位。
- 父项只有在自己的 P′ 对应同一个子提案替换关系时，才能据此继续向上传递。必须重新应用自身边距、上下限和分配规则；例如折行后分组变化，不能直接把原有各行的最小高度相加。缺失的附加值不向上伪造。

### 生命周期与复用

附加尺寸属于本次成功贡献，随主结果一起校验、隔离和返回。相同自然查询命中缓存时，保留原有附加尺寸及其依赖；读取它不产生新的子项请求。所有实际读取的上下文依赖都要随命中向外传播。不能保证依赖完整时，不得共享该结果。

这不是跨提案缓存推断。执行器不把 P 的普通结果登记为 P′ 的命中，也不从完整布局猜测最小值。若另行请求 P′，仍适用原有查询规则。生成子项与绑定句柄不因此获得跨回调身份；不按文本、内容哈希或作者 ID 合并不同来源。复用范围不跨编译批次。

## 行为、失败语义与兼容性

- 只实现原单轴贡献或只返回完整布局的组件仍然合法。没有附加尺寸时执行器不主动补测，父项不得依赖提供者一定返回该字段。旧消费者只读主尺寸仍得到原答案。内置和自定义组件沿同一 `CompositeDefinition` 路径执行。
- 附加尺寸必须有限且非负。错误轴、非法提案下携带该值、负数及非有限值均是提供者契约错误，沿现有 fatal 路径拒绝，不静默丢弃或写入缓存。语义等价由提供者保证，运行时不执行第二次查询来验证其声明。
- 不得借调整查询次序改变必要失败的优先级、原因和来源。不能保证时保留既定顺序。必要查询失败仍由当前回调处理；失败句柄、资源、告警、引用发布、产物和重放权不随尺寸传播。
- 尺寸不证明真实几何已完成。最终提案变化、基线、溢出、裁剪、具名锚点和提交仍遵守完整布局契约。最终输出、默认行为、React 与 Vanilla 的作者表达不变。
