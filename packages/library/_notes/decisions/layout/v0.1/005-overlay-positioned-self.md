---
description: 将 OverlayLayout 坐标定位子项及 positionedLayoutSlotOf 的自身支点契约由 anchor 升级为 self，统一支持命名锚点、比例与局部坐标三类形态。
keywords: OverlayLayout、LayoutSelfPoint、LayoutSelfPointKind、LayoutSelfPointSchema、IRLayoutSelfPoint、positionedLayoutSlotOf、InputPositionedLayoutSlot、self、Anchor
---

# ADR-005：升级 OverlayLayout 坐标定位自身支点为 LayoutSelfPoint（self）

- 状态：Accepted（2026-12-14，人工确认）
- 提案日期：2026-12-14
- 关联：[Layout v0.1 roadmap](../../../roadmaps/layout/v0.1.md) · [Layout 包家族](./001-layout-package-family.md) · [OverlayLayout](../../standard/v0.1/010-overlay-layout.md) · [Math Bounds 复用](./003-math-bounds.md)

## 背景与目标

`OverlayLayout` 的 `positioned` 放置模式此前用 `at: { x, y }` 描述相对容器 `contentBounds` 起点的目标位置，用 `anchor: { x, y }` 描述子项自身槽位内的 `[0, 1]` 归一化参考点。原设计存在两个语义与表达问题：

1. **命名混淆与跨包同名异构**：`at` 与 `anchor` 并列时缺乏父/子归属区分，读者易将 `anchor` 误解为按容器边界比例定位；同时 `@retikz/core` 中 `Anchor` / `CenterAnchor` 已约定为 9 宫格命名锚点枚举，而 `OverlayLayout` 的 `anchor` 却是二维数值对象。
2. **自身参考点表达单一**：作者无法直接用语义化的 9 宫格命名锚点（如 `'center'`、`'top-left'`）或相对槽位左上角的局部绝对坐标（如 `{ kind: 'position', x: 12, y: 8 }`）指定子项支点。

本决策将子项自身支点字段由 `anchor` 统一升级为 `self`，引入领域无关的槽位自身参考点契约 `LayoutSelfPoint`，同步收敛 `@retikz/layout` 的 `OverlayLayout` 与公共定位几何辅助 `positionedLayoutSlotOf`，并在 `@retikz/layout-vanilla`、`@retikz/layout-react` 间维持完全一致的作者契约。

## 核心决策

- **统一自身参考点契约 `LayoutSelfPoint`**：作为 `@retikz/layout` 公共槽位定位词汇，闭合支持三类 100% JSON 可序列化形态：
  1. **命名锚点**：直接复用 `@retikz/core` 导出的 `CenterAnchor` 与 `Anchor` 9 宫格枚举（`'center' | 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'`），等价于对应边角或中心比例点。
  2. **归一化比例**：`{ kind: 'fraction', x, y }`，`x`、`y` 均为 `[0, 1]` 闭区间内的必填有限数值，按子项槽位宽高比例定位。
  3. **局部坐标**：`{ kind: 'position', x, y }`，`x`、`y` 均为必填有限数值，表示相对子项槽位左上角的物理坐标偏移（允许负值或超出槽位宽高）。
- **字段归属清晰分离（`at` vs `self`）**：`OverlayPlacementSchema` 的 `positioned` 分支保留 `at: { x, y }` 专责父容器 `contentBounds` 内的局部绝对坐标，将 `anchor` 替换为 `self`（缺省为 `'center'`）专责子项自身槽位参考点。相对父容器内容区的 9 宫格对齐、拉伸与基线对齐继续由 `placement.kind = 'aligned'` 承担，不在 `at` 侧引入 `anchor` 或 `fraction`，避免与 `aligned` 产生写法重叠或在 `content` 自适应尺寸下引入求解规则分叉。
- **跨包公共几何契约同步**：`positionedLayoutSlotOf`（`InputPositionedLayoutSlot`）被 `OverlayLayout` 与 `@retikz/standard` 图例共同消费，同步将其 `anchor` 替换为 `self: IRLayoutSelfPoint`，由同一套支点偏移解析语义驱动。
- **产物结构稳定**：`OverlayLayoutArtifact` 的 `items[].position`（`target` 与 `slotAnchor`）维持原有 JSON 形态不变；`slotAnchor` 按解析后的 `self` 支点在容器 allocation 坐标系中记录真实坐标，内置辅助框无需改变图层语义。
- **跨宿主对等**：`@retikz/layout-vanilla` 与 `@retikz/layout-react` 的叠放子项配置均直接派生自 `@retikz/layout` 的 `IROverlayLayoutItem`，表达完全相同的 `placement.self` 契约，不增加仅限单宿主的平行语义。

## 公开契约

### `@retikz/layout`

**新增枚举、Schema 与类型**：

```ts
export const LayoutSelfPointKind = {
  Position: 'position',
  Fraction: 'fraction',
} as const;

export type LayoutSelfPointKind = ValueOf<typeof LayoutSelfPointKind>;

export const LayoutSelfPointSchema: ZodType<IRLayoutSelfPoint>;

export type IRLayoutSelfPoint =
  | CenterAnchor
  | Anchor
  | { kind: 'fraction'; x: number; y: number }
  | { kind: 'position'; x: number; y: number };
```

- `LayoutSelfPointSchema` 的 `fraction` 与 `position` 分支均为 `strictObject`，拒绝未知字段；`fraction` 的 `x`、`y` 复用 `@retikz/foundation` 的 `NormalizedFractionSchema`（闭区间 `[0, 1]`）；`position` 的 `x`、`y` 要求有限数值。

**变更与删除**：

- `OverlayPlacementSchema`（`positioned` 分支）与 `IROverlayPlacement`：
  - **删除**：`anchor?: { x?: number; y?: number }`（原默认 `{ x: 0.5, y: 0.5 }`）
  - **新增**：`self?: IRLayoutSelfPoint`（缺省默认 `'center'`）
  - `at: { x: number; y: number }`、`width?: number`、`height?: number` 保持不变。
- `InputPositionedLayoutSlot` 与 `positionedLayoutSlotOf`：
  - **删除**：`anchor: Readonly<{ x: number; y: number }>`
  - **新增**：`self: IRLayoutSelfPoint`（必填，复用 `LayoutSelfPoint` 语义；其余字段 `content`、`at`、`offset`、`size` 与返回类型 `BoundsRect` 保持不变）。

```ts
export type InputPositionedLayoutSlot = Readonly<{
  content: BoundsRect;
  at: Readonly<{ x: number; y: number }>;
  self: IRLayoutSelfPoint;
  offset: Readonly<{ x: number; y: number }>;
  size: Readonly<{ width: number; height: number }>;
}>;

export declare const positionedLayoutSlotOf: (input: InputPositionedLayoutSlot) => BoundsRect;
```

### `@retikz/layout-vanilla` 与 `@retikz/layout-react`

- `InputOverlayLayoutItem`（`@retikz/layout-vanilla`）与 `OverlayLayoutItemProps`（`@retikz/layout-react`）自动继承更新后的 `IROverlayLayoutItem`，支持相同的 `placement: { kind: 'positioned', at, self?, width?, height? }` 契约，无独立差异。

### `@retikz/standard`

- 连续图例内部对 `positionedLayoutSlotOf` 的调用同步迁移为 `self: 'top-left'`（对外公开契约不变）。

## 行为、默认值、失败语义与兼容性

- **支点偏移求解**：设子项槽位尺寸为 `(w, h)`，支点相对槽位左上角的偏移 `(dx, dy)` 按如下规则确定：
  - 命名锚点：水平方向 `left` / `top-left` / `bottom-left` 取 `0`，`center` / `top` / `bottom` 取 `0.5 * w`，`right` / `top-right` / `bottom-right` 取 `w`；垂直方向 `top` / `top-left` / `top-right` 取 `0`，`center` / `left` / `right` 取 `0.5 * h`，`bottom` / `bottom-left` / `bottom-right` 取 `h`。
  - `{ kind: 'fraction', x, y }`：`dx = x * w`，`dy = y * h`。
  - `{ kind: 'position', x, y }`：`dx = x`，`dy = y`。
- **槽位与尺寸计算**：
  - 槽位原点：`slot.x = content.x + at.x + offset.x - dx`，`slot.y = content.y + at.y + offset.y - dy`。
  - 当 `sizeParticipation === 'include'` 时，容器固有尺寸仍按 `at + offset - (dx, dy) + (w, h) + margin.{right, bottom}` 的非负右/下边界贡献计算。
  - 编译产物 `items[].position.slotAnchor` 为 `(slot.x + dx, slot.y + dy)`，精确与 `target` 重合。
- **默认值**：`positioned` 分支省略 `self` 时默认为 `'center'`（几何结果等价于原 `{ x: 0.5, y: 0.5 }`）。
- **失败语义**：
  - 传入旧字段 `placement.anchor` 或在 `self` 对象中传入未知字段时，由 `strictObject` 在 schema 校验阶段立即拒绝（fail-loud）。
  - 传入非法命名锚点、`fraction` 超出 `[0, 1]`、缺失 `x`/`y`、非有限数值（`NaN` / `Infinity`）或非法 `kind` 时，schema 校验失败。
  - 运行时直接调用 `positionedLayoutSlotOf` 产生非有限槽位原点或非法宽高时，继续抛出 `RetikzLayoutErrorCode.GeometryInvalid`。
- **兼容性（Breaking）**：直接移除 `placement.anchor` 与 `InputPositionedLayoutSlot.anchor`，不提供向后兼容别名、迁移回退或双轨解析。
