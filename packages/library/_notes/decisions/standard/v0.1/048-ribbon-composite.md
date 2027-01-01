---
description: 在 @retikz/standard/ribbon 下建立与 Path 彻底解耦的单一 Ribbon Composite，覆盖分段关键点路径、多形态内置断面、端面引导曲线、双截面展开与互斥联合标签契约
keywords: Ribbon、Standard、Composite、断面、端面方向、和弦、桑基、关键点宽度、互斥联合标签
---

# ADR-048：`@retikz/standard/ribbon` 独立流带 Composite 设计

- 状态：Accepted（2027-01-01）
- 决策日期：2027-01-01
- 替代关系：替代 [ADR-024](./024-ribbon-as-standard-path-kind.md)、[Extension ADR-001](../../extension/v0.1/001-ribbon-endpoint-outline.md)、[Extension ADR-002](../../extension/v0.1/002-ribbon-endpoint-label.md)（旧方案依赖已移除的 Core 自定义 Path 扩展机制）；[Plot ADR-028](../../../../viz/_notes/decisions/plot/v0.2/028-path-ribbon.md) 后续另行迁移接入本契约
- 关联：[Standard 标准库设计](../../../architecture/standard-library-design.md) · [ADR-029](./029-shape-composites.md) · [Standard v0.1 roadmap](../../../roadmaps/standard/v0.1.md)

## 背景与目标

Core 已移除自定义 `Path` 扩展机制（`PathDefinition`、`kind` / `kindOptions`），`Path` 收敛为纯粹的描边/填充路径原语。旧版基于 `Path kind='ribbon'` 的实现及 `boundary` 双边界模式、运行时 `RibbonWidthProfile` / `RibbonCap` 外部注册体系已一并清理。

本决策在 `@retikz/standard` 下重新设计独立的流带组件 `Ribbon`：

1. **与 `Path` 彻底解耦**：拥有独立的持久化 JSON Schema 与 `namespace: 'standard', type: 'ribbon'` Composite 契约，不依赖 `Path` 的步骤命令或节点前向引用体系，最终全部下沉为 Core 既有闭合 `IRPath` 与纯文本 `IRNode`（封装于 `IRScope`），不新增 Scene 图元或 renderer 分支。
2. **面向官方能力收敛，取消外部高拓展体系**：只为 Retikz 官方绘图与上层可视化提供内置完备能力，不再对外暴露运行时 profile / cap 注册表与 `defineXxx` 工厂；同时在内部通过统一的断面几何契约与严格 `kind` 判别联合，为后续官方平滑追加更多断面类型预留零破坏演进空间。
3. **高语义紧凑表达**：用关键点分段连接、端面方向对曲线的自然引导、关键点宽度插值、法向/端面平行两种截面展开及互斥联合标签，覆盖桑基/冲积流带、径向圆弧流图（含「先出直线带标签再 S 曲线过渡」）、经典和弦图与变宽流程箭头带等高频场景。

## 核心决策

### 1. 归属、入口与单一组件形态

- 新增独立子入口 `@retikz/standard/ribbon`，对等新增 `@retikz/standard-vanilla/ribbon` 与 `@retikz/standard-react/ribbon`；三包根入口不重复转发。
- 三端表达同一宿主无关持久化语义：Direct JSON（`IRRibbon`）、Vanilla（`ribbon(options)` 与 `ribbonInputEmbedAdapter`）、React（`<Ribbon ... />`）。
- 只导出单一 `Ribbon` Composite（`namespace: 'standard', type: 'ribbon'`），不按曲线或和弦形态拆成多个平级组件，也不保留旧 `boundary` 双边界模式（区间面积带由 Plot `Area`/`Interval` 直接下沉 Core 闭合 `Path` 承担）。
- **与外部图元的职责边界**：`Ribbon` 仅表达单条流带轮廓、起止断面与附着在单条流带上的标签；桑基竖矩形柱、和弦外环扇区、槽位排布及汇总标题均由外部宿主（`Node` / `Rectangle` / `Sector` 或上层布局）组合。
- 延续 [ADR-029](./029-shape-composites.md) 对 Standard 几何计算型 Composite 的坐标边界：`Ribbon` 使用显式局部笛卡尔坐标，不做同级命名节点前向引用或自动节点边界裁剪。

### 2. 分段关键点路径与端面方向对曲线的引导

- 中心骨架由必填起止端点 `start`、`end` 与可选中间经由点 `via` 构成；支持全局默认连接方式 `curve` 与 `via` / `end` 的局部 `curve` 覆写，使同一条流带可以混合严格直线段与平滑曲线段（例如先水平直出一段承载文字，再 $C^1$ 连续切入 S 曲线）。
- **端面方向与曲线协同规则**：
  - `line`：严格直线段，端面方向仅决定截口角度（允许斜交贴合），不弯曲直线。
  - `s-curve`（默认）：由起止端面法向（或显式 `tangent`）自动生成平滑三次贝塞尔；在 `direction: 'auto'` 且无显式切线、圆心弧或前导直段继承时，按该段主位移轴自动推导水平或竖直切线（`|dx| >= |dy|` 水平进出，`|dy| > |dx|` 竖直进出）；若前一段为 `line`，衔接点自动继承直段切线保持 $C^1$ 连续。
  - `chord`：面向收敛焦点 `focus` 的和弦曲线（当首尾均为同圆心 `arc` 断面且省略 `focus` 时自动复用该圆心）；默认张力 $2/3$，对无中间变宽的 2 点和弦流带直接由首尾真实接点向焦点生成精确贝塞尔侧边（等价经典 `d3.ribbon`，避免大宽度近圆心内侧自交）。
  - `smooth`：连续关键点穿点平滑曲线（复用 `@retikz/math` 穿点插值）；首尾显式声明端面方向或切线时作为边界切线约束。
  - `arc`（单段局部连接）：圆弧连接段，用于环形或径向绕行流带。
- **断面与端面朝向的联动**：
  - `direction: 'auto'`（默认）：当该端断面为带 `center` 的 `arc` 时自动采用径向方向（`side: 'inner'` 朝圆心、`side: 'outer'` 背离圆心）；否则垂直于当地中心线切线。
  - `direction: 'vertical' | 'horizontal'` 或无向显式角度/向量：定义端面截口朝向，默认沿朝向相邻关键点的一侧出/入射；同侧 U 形回弯或自环通过关键点显式 `tangent` 消除方向歧义。

### 3. 可演进的内置断面契约与双模式截面展开

- **断面架构面向多类型演进**：所有内置断面共享统一的内部断面求值抽象（基于端面局部基底，分别输出左右真实侧边接点、开放 `PathCommand[]` 端面轮廓与有效外向轴），原生兼容五类几何特征：外延 vs 尖端内缩对齐、内凹深度检查、左右不对称接点、翼展超带宽、断面反推法向。后续官方新增断面（如斜切、椭圆弧、波浪等）只需增加判别分支与纯求值函数，主轮廓拼接、侧边收口、端面标签支撑线与视觉包围盒均自动生效。
- **断面输入形态**：无参断面支持字符串简写（`'flat'`、`'square'`、`'round'`、`'arrow'`、`'chevron'`），带参断面统一为严格 `kind` 判别联合对象。
- **宽度与截面展开**：
  - 宽度由顶层默认 `width`、关键点局部 `width` 及可选按总弧长比例声明的 `widthStops` 共同确定，省略处按 `widthInterpolation`（`'smooth'` / `'linear'` / `'step'`）沿弧长插值，覆盖等宽、渐变与“中间细两边粗”等形态。
  - 截面展开支持两种正交模式：`crossSection: 'normal'`（默认，沿中心线法向等厚扩张）与 `crossSection: 'section'`（沿首尾端面轴平行插值展开，精确还原桑基/冲积图的平行 S 曲线质感并在陡斜交叉处避免内侧自交）。
  - 直线段配合线性宽度的左右边界直接输出精确直线段，不进入样条拟合；曲线段或非线性宽度按弧长内部自适应采样后用 `@retikz/math` 拟合侧边，不对外暴露底层 `sampling` 数值参数。

### 4. 统一且结构互斥的标签契约

- 单一 `label` 字段（单对象或非空数组）统一承接沿带标签与端面标签，全部经 Core `CompositeLayoutContext.measureTextBlock` 精确测量后下沉为纯文本 `IRNode`。
- 互斥字段由 Schema 联合类型直接区分，禁止用运行时 `refine` 兜底无效组合：
  - **沿带带内**（`placement?: 'inside'`）：不允许 `side` 与 `distance`；
  - **沿带带外**（`placement: 'outside'`）：允许 `side` 与 `distance`；
  - **端点支撑线**（`position: 'start' | 'end'`）：允许 `placement: 'outside' | 'inside'` 与 `distance`，不允许 `side`，且定位严格基于最终端面轮廓的外向极值支撑线。

## 基础数据结构与公开契约

### 公开导出清单

| 入口                              | 公开导出                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@retikz/standard/ribbon`         | `RibbonSchema`、`IRRibbon`、`InputRibbonConfig`、`createRibbon(input)`、`ribbonDefinition`、`ribbonProvider`、`StandardRibbonType`、`RibbonStartSchema`、`IRRibbonStart`、`RibbonEndSchema`、`IRRibbonEnd`、`RibbonViaSchema`、`IRRibbonVia`、`RibbonCapSchema`、`IRRibbonCap`、`RibbonLabelSchema`、`IRRibbonLabel`、`RibbonWidthSchema`、`IRRibbonWidth`、`RibbonWidthStopSchema`、`IRRibbonWidthStop` 及枚举常量 `RibbonCurve`、`RibbonSegmentCurve`、`RibbonCrossSection`、`RibbonAlignment`、`RibbonWidthInterpolation`、`RibbonCapKind`、`RibbonArcSide`、`RibbonArcBend`、`RibbonArcSweep`、`RibbonArrowTip`、`RibbonStrokeSides`、`RibbonLabelPlacement`、`RibbonLabelSide`、`RibbonLabelRotate` |
| `@retikz/standard-vanilla/ribbon` | `ribbon(options)`、`RibbonOptions`、`ribbonInputEmbedAdapter`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `@retikz/standard-react/ribbon`   | `Ribbon`、`RibbonProps`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### 顶层持久化契约 `RibbonSchema`（`IRRibbon`）

继承 Core `DrawableInstanceSchema`（`id`、`key`、`class`、`zIndex`、`meta`、`animations`、`paintOnly`、`pointerEvents`）与 `PathTransformSchema`（`rotate`、`scale`）：

| 字段           | 类型                                                               | 必填 | 默认值与语义                                                                                                                   |
| -------------- | ------------------------------------------------------------------ | :--: | ------------------------------------------------------------------------------------------------------------------------------ |
| `namespace`    | `'standard'`                                                       |  是  | Composite 命名空间常量                                                                                                         |
| `type`         | `'ribbon'`                                                         |  是  | Composite 类型标识                                                                                                             |
| `start`        | `RibbonStart`（`[number, number]` 或对象）                         |  是  | 必填起点坐标，及可选 `width`、`tangent`、`direction`（默认 `'auto'`）、`cap`（默认 `'flat'`）                                  |
| `end`          | `RibbonEnd`（`[number, number]` 或对象）                           |  是  | 必填终点坐标，及可选 `width`、`tangent`、`direction`、`cap`、`curve`、`tension`                                                |
| `via`          | `Array<RibbonVia>`                                                 |  否  | 可选中间经由点；省略或空数组表示从 `start` 直连 `end`                                                                          |
| `curve`        | `'line' \| 's-curve' \| 'smooth' \| 'chord'`                       |  否  | `'s-curve'`；未在单点或 `end` 覆写时的默认段连接方式                                                                           |
| `tension`      | 有限正数                                                           |  否  | 按 `curve` 取默认值：`s-curve` 为 `0.5`，`chord` 为 `2/3`，`smooth` 为 `1`（`line` 不使用）                                    |
| `focus`        | `[number, number]`                                                 |  否  | 仅 `chord` 使用的收敛焦点；两端为同圆心 `arc` 断面时自动取该圆心                                                               |
| `width`        | `RibbonWidth`（非负有限数或 `{ value?, stops?, interpolation? }`） |  否  | 默认 `24`；支持常宽简写或配置默认宽（`value` 默认 `24`）、递增弧长停靠点 `stops` 与插值方式 `interpolation`（默认 `'smooth'`） |
| `align`        | `'center' \| 'left' \| 'right'`                                    |  否  | `'center'`；相对中心线前进方向的横向分配                                                                                       |
| `crossSection` | `'normal' \| 'section'`                                            |  否  | `'normal'`；`'section'` 表示沿首尾端面轴平行插值展开                                                                           |
| `label`        | `RibbonLabel \| [RibbonLabel, ...RibbonLabel[]]`                   |  否  | 附着在流带或端面支撑线上的一个或多个标签                                                                                       |
| `style`        | `IRPathStyle`（复用 Core `PathSchema.shape.style`）                |  否  | 默认 `fill` 继承主题/主色、`stroke: 'none'`                                                                                    |
| `strokeSides`  | `'all' \| 'edges' \| 'caps'`                                       |  否  | `'all'`；`'edges'` 仅描两条侧边，`'caps'` 仅描首尾端帽                                                                         |

### 端点与中间关键点契约

```ts
type RibbonTangent = number | [number, number]; // 沿流向的切线角（度）或非零向量
type RibbonSectionDirection = 'auto' | 'vertical' | 'horizontal' | number | [number, number];

type RibbonStart =
  | [number, number]
  | {
      position: [number, number];
      width?: number;
      tangent?: RibbonTangent;
      direction?: RibbonSectionDirection; // 默认 'auto'
      cap?: RibbonCap; // 默认 'flat'
    };

type RibbonEnd =
  | [number, number]
  | {
      position: [number, number];
      width?: number;
      tangent?: RibbonTangent;
      direction?: RibbonSectionDirection; // 默认 'auto'
      cap?: RibbonCap; // 默认 'flat'
      curve?: 'line' | 's-curve' | 'smooth' | 'chord' | 'arc';
      tension?: number;
    };

type RibbonVia =
  | [number, number]
  | {
      position: [number, number];
      width?: number;
      tangent?: RibbonTangent;
      curve?: 'line' | 's-curve' | 'smooth' | 'chord' | 'arc';
      tension?: number;
    };
```

### 断面契约

```ts
type RibbonCap =
  | 'flat'
  | 'square'
  | 'round'
  | 'arrow'
  | 'chevron'
  | { kind: 'flat' }
  | { kind: 'square'; length?: number } // 默认 width / 2
  | { kind: 'round' }
  | { kind: 'arc'; center: [number, number]; side?: 'inner' | 'outer' } // 默认 side: 'inner'
  | { kind: 'arc'; bulge: number } // 有符号拱高：正外凸、负内凹
  | { kind: 'arc'; radius: number; bend?: 'outward' | 'inward'; sweep?: 'short' | 'long' } // 默认 outward + short
  | { kind: 'arrow'; length?: number; wing?: number; tip?: 'align' | 'extend' } // 默认 tip: 'align'
  | { kind: 'chevron'; depth?: number }; // 默认 width * 0.35
```

### 互斥联合标签契约 `RibbonLabelSchema`

共享字段（继承 Core `LabelVisualStyleSchema`）：`text: IRTextBlock`（必填）、`align?: 'start' | 'middle' | 'end'`（默认 `'middle'`）、`rotate?: 'none' | 'tangent' | 'radial' | number`（默认 `'none'`）、`keepUpright?: boolean`（默认 `true`）。

| 互斥变体       | 判别特征                                                                            | 专属字段与默认值                                                                               | 静态禁止字段       |
| -------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------ |
| **沿带带内**   | `position?: number \| { segment: number; offset?: number }`，`placement?: 'inside'` | `position` 默认 `0.5`；`placement` 默认 `'inside'`                                             | `side`、`distance` |
| **沿带带外**   | `position?: number \| { segment: number; offset?: number }`，`placement: 'outside'` | `side?: 'left' \| 'right'`（默认 `'left'`）；`distance?: number`（非负，默认 `6`）             | —                  |
| **端点支撑线** | `position: 'start' \| 'end'`                                                        | `placement?: 'outside' \| 'inside'`（默认 `'outside'`）；`distance?: number`（非负，默认 `6`） | `side`             |

> `{ segment, offset? }` 中 `segment` 为 0-based 非负整数索引（范围 `[0, (via?.length ?? 0)]`），`offset` 为该段局部弧长比例（`[0, 1]`，默认 `0.5`）。

### 多端工厂与组件签名

- `@retikz/standard/ribbon`：`createRibbon(input: InputRibbonConfig): IRRibbon`
- `@retikz/standard-vanilla/ribbon`：`ribbon(options: RibbonOptions): InputEmbed<RibbonOptions>`
- `@retikz/standard-react/ribbon`：`<Ribbon {...props} />`（`RibbonProps = WithReactItemKey<RibbonOptions> & HydrationEventProps`，事件/ref 等宿主属性不进入 IR）

## 行为、失败语义与兼容性

- **样式与渲染**：主体轮廓输出为单个闭合 Core `IRPath`；当 `strokeSides` 为 `'edges'` 或 `'caps'` 且存在可见描边时，主体填充路径使用 `stroke: 'none'`，并额外叠加两条无填充开放描边 `IRPath`（`'edges'` 对应左右侧边、`'caps'` 对应首尾端帽），避免未选边界出现描边重影。整体包裹于 Core `IRScope` 统一承接 `id`、`zIndex`、`rotate`、`scale`、`meta`、`animations`、`paintOnly`、`pointerEvents`。
- **零宽与退化语义**：
  - 允许局部或整条流带 `width: 0`（如汇成尖点）；`flat` / `square` / `round` / `chevron` 退化为单点不报非有限错误；零宽且带显式半径的 `arc` 无法定义扫掠方向时明确报几何错误。
  - 整体中心线长度为 `0`（所有关键点重合）时 fail-loud，不静默返回空图元。
- **失败语义（均抛出带字段路径的结构化 `RetikzStandardError`）**：
  - 未知字段、非法互斥组合（如沿带带内传 `side`/`distance`、端点标签传 `side`、`start` 传 `curve`/`tension`、`arc` 混用 `center` 与 `bulge`）、`widthStops` 的 `offset` 越界或非严格递增以及零长度方向向量/切线向量在 Schema 入口拒绝；
  - `label.position.segment` 越界、显式端面或圆心弧切线与当地切线平行导致截口退化、`arc` 半径小于端面半弦长（无法过两接点）、首尾 `arrow(tip: 'align')` 内缩或内凹深度超过有效路径长度导致穿透、以及 `chord` 无法确定收敛焦点（非共享圆心且未提供 `focus`）时在编译期明确 fail-loud。
- **兼容性**：全新子入口与新 Schema，不保留旧 `Path kind='ribbon'`、`kindOptions`、`RibbonWidthProfile` / `RibbonCap` 运行时注册表、`boundary` 模式或旧文档路径的兼容别名。
