---
description: 布局组合 API 直接使用 Math 矩形和四边距离类型，移除 Layout 专属只读别名
keywords: Layout、Math、LayoutRect、LayoutInsets、BoundsRect、BoundsInsets
---

# ADR-003：布局组合直接使用 Math 几何类型

- 状态：Accepted
- 决策日期：2026-12-13
- 关联：[Layout 包族与组合契约](./001-layout-package-family.md)

## 背景与目标

布局组合和图例排版使用相同的矩形和四边距离。Layout 的两个别名只给 Math 类型增加浅只读修饰，没有表达新的坐标系、单位或校验规则。让调用方直接使用几何类型的定义来源，不必在两个包之间选择同一数据的名称。

## 决策与兼容性

从 `@retikz/layout` 根入口删除 `LayoutRect = Readonly<BoundsRect>` 和 `LayoutInsets = Readonly<BoundsInsets>`。原先引用两者的参数、返回值和字段分别改用 `@retikz/math` 的 `BoundsRect` 和 `BoundsInsets`，不经 Layout 转导。其他成员的名称、可选性和外层只读修饰不变。布局产物的 `LayoutArtifactRect` 仍由其 Schema 定义。

这是 TypeScript 导入路径与只读约束的破坏性变更。旧名称不保留别名；调用方直接从 Math 导入对应类型。矩形的 `x`、`y`、`width`、`height` 和边距的 `top`、`right`、`bottom`、`left` 仍是必填数值。

[原组合契约](./001-layout-package-family.md)中输入只读的要求仍约束实现：求解器不得原地修改输入。类型不再给这些几何字段额外添加只读修饰，也不承诺返回对象可写。既有冻结行为、几何校验、错误语义、IR、场景输出及 React 和 Vanilla 的作者写法保持不变。

## 受影响的组合接口

以下字段均为必填，不新增默认值：

- `CanonicalLayoutContainerBox.padding` 改为 `BoundsInsets`。
- `InputPositionedLayoutSlot.content`、`PlacedLayoutChild.slotBounds`、`PairedFlowPlan.bounds` 和 `PairedFlowSlot.primary` 改为 `BoundsRect`；`PairedFlowSlot.secondary` 改为 `BoundsRect | null`。

直接引用这些几何类型的公开函数签名更新为：

```ts
export declare const contentRectOf: (allocation: BoundsRect, padding: BoundsInsets) => BoundsRect;
export declare const positionedLayoutSlotOf: (input: InputPositionedLayoutSlot) => BoundsRect;
export declare const exactLayoutProposal: (slot: BoundsRect) => LayoutProposal;
export declare const placeLayoutChild: (
  input: Readonly<{
    context: CompositeCompileContext;
    handle: LayoutProbeChild;
    slotBounds: BoundsRect;
    key: string;
    sourceIndex: number;
    existingResult?: LayoutChildResult;
  }>,
) => PlacedLayoutChild;
export declare const replayLayoutChildren: (
  context: CompositeCompileContext,
  children: ReadonlyArray<Pick<PlacedLayoutChild, 'result' | 'translation'>>,
  allocation: BoundsRect,
  overflow: LayoutOverflow,
) => CompositeCompileChild;
```
