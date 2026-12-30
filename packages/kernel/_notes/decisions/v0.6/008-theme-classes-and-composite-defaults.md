---
description: 确立 IRScene.theme.classes 具名样式类、元素级 class 分组定位与样式覆盖、Scope.class 向下传递规则，以及 StyleDefaultsSchema 同级 namespace:type 复合组件默认通道与 CompositeDefinition.defaultsSchema 扩展契约。
keywords: IRThemeClasses、IRClassValue、ClassName、CompositeDefaultKey、StyleDefaultsSchema、CompositeDefinition、defaultsSchema、theme.classes、Scope.class、样式级联
---

# ADR-008：全局 `theme.classes`、元素 `class` 体系与复合组件默认扩展通道

- 状态：Accepted
- 决策日期：2026-12-30
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[ADR-005](./005-theme-structure-and-tokens.md)、[ADR-007](./007-theme-defaults-and-style-cascade.md)、[通用视觉主题设计](../../../../notes/architecture/visual-theme-design.md)

## 背景与目标

ADR-005 至 ADR-007 建立了全局 `IRScene.theme`（Token + `defaults`）与 `Scope.defaults` 级联，但仍缺三项能力：同级多角色样式复用、一对多语义定位标签（隔离 SVG DOM `class`），以及轻量多实例 Composite 通过 `defaults`/`classes` 复用视觉配置的统一扩展协议。

本决策以结构化字典 `theme.classes` 复用统一 `StyleDefaultsSchema`（不引入 CSS 选择器 DSL 或 `extends`），为元素接入 `class`、开放 opt-in `"namespace:type"` 复合默认通道，并在 `Scene` 保留只读 `classes`。

## 核心决策

### 1. 全局 `theme.classes` 与两层合并语义

- `IRTheme` 与 `ThemeOverrides` 新增 `classes?: Record<IRClassName, IRStyleDefaults>`；`CanonicalTheme` 产出冻结 `classes: Readonly<Record<string, MergedStyleDefaults>>`。Core 内置 `classes` 为空 `{}`，多类组合统一由元素数组声明。
- **两层合并语义分离**：
  - **原始稀疏合并**（`mergeThemes` / `mergeRawStyleDefaults`，如嵌套 `<ThemeProvider>` + `<Layout theme>` 折叠为单一 `IRScene.theme`）：`classes` 按类名合并；Core 通道逐字段合并；同键 `"namespace:type"` 整对象后胜替换。
  - **编译期跨来源合并**（`resolveTheme`、`resolveScopeInheritance` 与元素解析）：按来源先校验再合并；Core 通道逐字段合并，`"namespace:type"` 在 `MergedStyleDefaults.composites` 中以有序层数组 `ReadonlyArray<Readonly<JsonObject>>` 无损保留，交由目标 Composite owner 合并。

### 2. 元素 `class`、`Scope.class` 与级联优先级

| 载体            | 支持 `class`              | 样式作用                                                | `Scene` 标签载体（`classes?: ReadonlyArray<string>`）                     |
| --------------- | ------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------- |
| `Node` / `Path` | `string \| Array<string>` | 按数组左 → 右叠加，高于 Scope 低于行内                  | 主图元或根 `GroupPrimitive`（不复制到 label / arrow / mark）              |
| `Scope`         | `string \| Array<string>` | 按 `reset → class → defaults` 并入 `scopeDefaults` 下传 | 该 `Scope` 自身 `GroupPrimitive`（不复制到子项；空但带 `class` 保留分组） |
| `Composite`     | `string \| Array<string>` | 并入入口继承态，馈送自身上下文与 `compose` 普通子图元   | 不合成额外 `GroupPrimitive`、不复制到子图元；通过 `context.classes` 读取  |
| `Coordinate`    | 不支持                    | —                                                       | —                                                                         |

- **全链路优先级（低 → 高）**：`内置 defaults < 外部 theme.defaults < 内联 theme.defaults < 外层 Scope（class → defaults） < 内层 Scope（reset → class → defaults） < 元素自身 class（左 → 右） < 元素行内属性`。
- **校验与放行边界**：类名须匹配 `/^[^\s.$]+$/` 且禁止 `"__proto__"`（含空格报错提示改用数组 `["a", "b"]`）；类表与复合键查找统一用 `Object.hasOwn`；未在 `theme.classes` 定义的合法类名宽松放行（跳过样式、保留语义标签）。
- **Core 保留字段剥离**：`class` 与 `paintOnly` / `pointerEvents` 同属 Core 保留实例字段，在交给第三方 `PathDefinition.schema` / `CompositeDefinition.schema` 前校验并剥离。
- **渲染隔离**：`ScenePrimitiveBase.classes` 按首次出现顺序去重，SVG 渲染器**禁止**将其写入 DOM `class` 属性，Canvas 忽略。
- **React / Vanilla 等价**：Vanilla 与 IR 同构使用 `class`；React 图元组件（`<Node>` / `<Path>` / `<Draw>` / `<Scope>`）统一暴露 `className?: IRClassValue` 并映射至 IR `class`，与宿主容器 `<Layout className={string} />` 严格分离。

### 3. 同级 `"namespace:type"` 复合默认通道与单一继承真源

- **定位与互斥**：`StyleDefaultsSchema`（及 `ScopeDefaultsSchema`）开放匹配 `/^[^:\s$]+:[^:\s$]+$/` 的同级复合默认通道（导出的 JSON Schema 同步约束 `additionalProperties: false` + `patternProperties`），服务轻量多实例 Composite；已有独立领域入口（`defaultPlot` / `defaultTable` 等）的整图级领域包不得同时声明 `defaultsSchema`。
- **`Scope.defaults.reset`**：抽离公开 `ScopeResetSchema`（`boolean | Array<StyleChannel | CompositeDefaultKey>`）；`true` 清空外层 Scope 累积的 Core 与全部复合通道，数组支持混合精准截断并回落至 `theme.defaults`。
- **`CompositeDefinition` 扩展**：新增可选泛型 `TDefaults extends JsonObject = never` 与条件字段 `defaultsSchema`（`defineComposite` 提供含/不含 `defaultsSchema` 双重载），贯通三阶段上下文（默认泛型 `JsonObject`）及 `withScope`；`RegisteredDefinition` 对上下文参数以 `never` 逆变擦除。
- **按来源校验（均以 `registerFatalProbeError` 登记为致命 `RetikzCoreError(Contract)`）**：
  - **内联 `IRScene`**：未注册、未声明 `defaultsSchema` 或字段非法均立即报错（附 `details.irPath` 与可用组件列表）；
  - **外部 `ThemeDefinition`**：未注册时静默跳过并移除，已注册则严格要求声明 `defaultsSchema` 且合法（附 `details.name` / `details.fieldPath`）。
- **单一入口继承真源**：进入 Composite `C`（键 `selfKey = "${namespace}:${type}"`）时，一次性由 `resolveScopeInheritance({ class: C.class }, parent)` 派生 `entryInheritance`；`context.defaults` 与 `context.compositeDefaults`（按 `selfKey` 读取、由外到内升序）均直接派生自同一继承态，试算、布局、回放与 `withScope` 共享单一真源。

## 公开契约摘要

```ts
export type IRClassName = string;
export type IRClassValue = IRClassName | Array<IRClassName>;
export type CompositeDefaultKey = `${string}:${string}`;

export type IRStyleDefaults = {
  style?: IRGraphicStyle;
  position?: IRPositionDefault;
  node?: IRNodeDefault;
  path?: IRPathDefault;
  [compositeKey: CompositeDefaultKey]: JsonObject;
};

export type IRScopeDefaults = IRStyleDefaults & {
  reset?: boolean | Array<StyleChannel | CompositeDefaultKey>;
};

export type IRThemeClasses = Record<IRClassName, IRStyleDefaults>;
// IRTheme / ThemeOverrides 新增 classes?: IRThemeClasses
// CanonicalTheme 新增 classes: Readonly<Record<string, MergedStyleDefaults>>
// MergedStyleDefaults 新增 composites?: Readonly<Record<CompositeDefaultKey, ReadonlyArray<Readonly<JsonObject>>>>
// CompositeContext<TDefaults = JsonObject> 新增 classes: ReadonlyArray<string> 与 compositeDefaults: ReadonlyArray<Readonly<TDefaults>>
// ScenePrimitiveBase 新增 classes?: ReadonlyArray<string>
```

## 兼容性与验证要点

- **小范围 breaking（v0.6）**：`class` 成为 Core 保留实例字段，接管第三方 Composite / Path 载荷中的同名 `class` 键；`CanonicalTheme` 新增只读 `classes`。未使用 `theme.classes` / `class` / `"namespace:type"` 的既有场景行为不变。
- **自定义路径描边开关**：显式 `stroke: 'none'` 关闭；任意有效显式 `stroke`（非内置 `defaults`、`Scope.class`、`path.class`、`path.style`）或实例侧显式 `strokeWidth`（`path.class`、`path.style`）开启描边。
- **契约覆盖**：验证类名格式与 `__proto__` 拦截、JSON Schema Draft 2020-12 导出、全链路级联、`Scope.class` 样式/标签分离、复合默认按来源校验与致命试算边界、Full/Weave 增量等价、SVG DOM 隔离及 React/Vanilla/IR 等价性。
