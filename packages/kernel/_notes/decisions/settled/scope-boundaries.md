---
description: 把图元放进同一组，可能是为了共同移动、隐藏内部名称、继承样式，或裁剪子树。
keywords: 'IRScope、IRNodeTarget、IRScopeDefaults、IRClip、局部坐标与名称可见性、scope、Scope、compile、GroupPrim、transforms、ChildSchema、nodeIndex'
---

# 作用域的名称、继承与裁剪

## 设计目的

把图元放进同一组，可能是为了共同移动、隐藏内部名称、继承样式，或裁剪子树。这些选择必须独立：仅为了统一样式而分组时，不应同时改变引用的可见范围。

## 决策

### 局部坐标与名称可见性

`IRScope` 是可命名的分组声明；`IRNodeTarget` 是对具名目标的引用，不是对其内部名称表的访问。

Scope 是可嵌套的容器：子项共享局部坐标、变换与继承环境，容器整体仍占父容器中的一个声明位置。是否隔离名字与是否形成一个图形组是两件事。

默认情况下，嵌套 Scope 不隐藏子项 id；显式 localNamespace 才让子项名字只在局部可见。内部从最近作用域向外查找，局部同名可遮蔽外层。Scope 自身的 id 在父作用域登记，不因隐藏子项而丢失外部引用入口。

同一作用域内重复登记 id 应发出诊断，按后登记者解析；不同局部作用域中的遮蔽不算重复。

带 id 的 Scope 以内容包络对外提供一个可定位的整体，无需把内部节点全部暴露给父作用域。局部名字隔离不隐藏 Scope 本身；空包络不应凭空增加可见面积。

命名作用域默认使用子树外包矩形；圆形包络使用相同点集的最小外接圆。包络用于外部连接，不生成可见的边框图元。`Scope` 自身从不自绘（已移除早期 `Scope.frame` 设想）；由 `calculateScopeEnvelopeBounds`、`mergeScopeEnvelopeBounds` 与 `calculateScopeRectangleEnvelope` 提供子树包络计算并供 Weave 增量复用。

`Scope.position` 统一取代早期 `placement`，支持 `[x, y]` 或 `{ kind: 'anchor', target, selfAnchor }`（采用 `IRScopeSelfPoint`），并支持旋转与缩放 `pivot`；定位按五步本征包络求值，禁止后代节点按对象标识反向引用祖先 Scope 的几何信息。

### 样式继承、交互属性与子树裁剪

`IRScopeDefaults` 表达传给后代的默认值；`IRClip` 描述子树裁剪，而非可继承的绘制样式。

容器默认值按宿主域分组：`defaults.style`、`defaults.node`（含 `label`）、`defaults.path`（含 `label` / `arrow`）与 `defaults.reset`（按通道重置继承），`font` 按字段合并。局部显式值优先于继承值；隔离默认样式不应同时切断坐标、变换或名称查找。

`paintOnly?: true` 与 `pointerEvents?: 'none'` 是正交的常规编译属性，统一覆盖 Node、Path、Scope 与 Composite，分别控制装饰性排除与指针命中关闭，替代早期 `hitTest`。

Scope 的裁剪在局部坐标中解释，作用于其子树；`IRClip` 采用 `{ kind, params }` 统一信封，通过单阶段 `ClipDefinition.lower` 输出后端中立的 `SceneClipPath`。Core 内置默认仅含 `rect` 裁剪并限制最大嵌套深度 `maxClipDepth = 32`，自定义裁剪走同一注册路径，renderer 只消费生成的裁剪几何。

Layout 能为根下的图形提供与 Scope 一致的样式环境，避免作者仅为统一样式而额外包装一层容器。

## 历史记录

- Kernel v0.2：区分分组、命名隔离与可连接包络（ADR-001、ADR-002、ADR-003）；统一容器默认值，按局部坐标裁剪子树（ADR-005、ADR-028、ADR-030）。
- Kernel v0.4：明确命名作用域的包络形状（ADR-005）；统一内置与自定义裁剪定义（ADR-027）。
- Kernel v0.5：确立 `Scope.position` 本征包络定位与祖先引用禁令、宿主分组 `defaults` 与通道重置、移除 `Scope.frame`、统一 `IRClip` 单阶段下沉及 `paintOnly`/`pointerEvents` 正交语义（ADR-002、ADR-030、ADR-031、ADR-044、ADR-049、ADR-057、ADR-067、ADR-068、ADR-073、ADR-088、ADR-096）。
