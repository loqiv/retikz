---
description: 确立全局 theme.defaults 抽象契约、Token 驱动的 Core 内置默认风格、Scope.reset 隔离边界、Path mark 独立默认通道及移除 Layout.rootScope 与 CompileOptions.labelDistance。
keywords: IRStyleDefaults、StyleDefaultsSchema、IRTheme、ThemeOverrides、CanonicalTheme、MergedStyleDefaults、IRPathMarkDefault、ScopeDefaultsSchema、theme.defaults、级联优先级
---

# ADR-007：全局 `theme.defaults`、内置默认风格与样式级联

- 状态：Accepted
- 决策日期：2026-12-28
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[ADR-005 主题结构与 Token](./005-theme-structure-and-tokens.md)、[ADR-006 Token 引用与解析](./006-token-reference-and-resolution.md)、[通用视觉主题设计](../../../../notes/architecture/visual-theme-design.md)

## 背景与目标

ADR-005 与 ADR-006 确立了全局单一视觉入口 `IRScene.theme`、7 个闭合抽象 Token 域与 `$token` 引用语法，但图元默认样式仍存在四处割裂：

1. **缺乏根级默认样式入口**：`IRScene` 上没有 `defaults`，纯 IR / Vanilla 场景只能手动在最外层包一层 `IRScope`；React `<Layout>` 为此额外提供仅 JSX 模式可用的 `rootScope={{ defaults }}` 语法糖并隐式插入一层 `<Scope>`，导致顶层 `sourcePath` 偏移且 `ir` 模式不可用。
2. **默认样式仍散落在硬编码常量与编译选项中**：`Node` / `Path` 的缺省形状、圆角、填充、描边、线宽、内边距、字体族及标签距离分散在各处硬编码与 `CompileOptions.labelDistance` 中，未接入新 Token 体系，开箱仍为裸透明黑框，无法随 `mode: 'dark'` 自动切换。
3. **默认契约归属与通道不完整**：默认样式 Schema 原先直接隶属于 `Scope`，未抽象为根与 Scope 共享契约；`Path` 沿线标记（`marks`）缺乏独立默认通道，被迫借用 `path.arrow` 顶层字段。
4. **缺少统一的主题默认解析与 `reset` 边界**：`theme.defaults` 与 `Scope.defaults` 需要统一的解析入口，并明确 `Scope.defaults.reset` 与全局主题默认的隔离关系。

本决策旨在：

- 先抽象与容器无关的 `IRStyleDefaults` 契约，由 `IRScene.theme.defaults`、`ThemeDefinition` 与 `IRScope.defaults` 统一复用；
- 在 `resolveTheme` 中将 `tokens` 与 `defaults` 统一解析为单一全局 `CanonicalTheme`，并落地一套基于抽象 Token 的 Core 内置默认风格；
- 确立清晰、面向 LLM 零歧义的正交级联规则、`style.color` 主色边界、`Scope.defaults.reset` 隔离语义与 `path.mark` 独立通道，并移除 `Layout.rootScope` 与 `CompileOptions.labelDistance`。

## 决策

### 1. 先抽象 `IRStyleDefaults`，再由 `IRTheme` 与 `IRScope` 分别复用

- 抽象通用图元默认样式契约 **`StyleDefaultsSchema` / `IRStyleDefaults`**（`{ style?, node?, path? }`），归属主题/样式抽象层，不含作用域专属的 `reset` 字段。
- `IRTheme` 接入可选字段 `defaults?: IRStyleDefaults`；外部命名主题定义 `ThemeDefinition.resolve({ mode })` 返回值由 `ThemeTokenOverrides` 升级为 **`ThemeOverrides = { tokens?, dark?, defaults? }`**，允许外部主题同时提供抽象 Token 与图元默认绑定。
- `ScopeDefaultsSchema` / `IRScopeDefaults` 收窄为 `StyleDefaultsSchema` 的薄扩展，仅补充作用域继承屏障 `reset?: boolean | Array<StyleChannel>`。
- `IRTheme` 不设 `dark.defaults`：默认样式通过引用 `$color.*` / `$shadow.*` 等 Token 自动响应 `mode: 'dark'`，保持单套结构与明暗语义解耦。

### 2. 补齐默认通道完整度并接入 `$spacing.*`

- **`PathDefaultSchema` 新增独立可选通道 `mark?: IRPathMarkDefault`**：承载沿线标记的样式（`MarkStyleSchema` 字段）与放置默认（`positionMode?`、`positionGeometry?`、`rotate?`），与端点箭头通道 `arrow` 解耦。已有 `marks` 仅继承 `path.mark`，不再借用 `path.arrow` 顶层字段；两者均只补全已有装饰，不创建缺省箭头或标记。
- **标签距离与断线留白支持 `$spacing.*`**：`NodeLabelConfigSchema.distance`、`PathLabelSchema.distance` 与 `PathLabelSchema.gap` 均升级为 `SpacingScalarSchema`（`number | SpacingTokenRef`）。
- **移除 `CompileOptions.labelDistance`**：节点标签默认距离统一归口至 `defaults.node.label.distance`（内置默认 `'$spacing.lg'` = 12）。

### 3. 统一主题解析与 Token 驱动的内置默认风格

- `resolveTheme` 一次性完成 `tokens` 与 `defaults` 的层叠合并并输出冻结的 **`CanonicalTheme`**（`{ name?, mode, tokens, defaults }`），外部 `ThemeDefinition.resolve` 返回的 `defaults` 与 `tokens` 一并校验。
- 内置默认样式直接消费 ADR-005/006 抽象 Token，替换散落的静态硬编码回退常量，开箱具备现代明暗自适应外观：

| 通道             | 字段                                                            | 内置默认值                                                                                                                | Light 展开值                            | Dark 展开值   |
| :--------------- | :-------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------- | :------------ |
| **共享 `style`** | `opacity` / `lineCap` / `lineJoin` / `blendMode` / `dashOffset` | `1` / `'butt'` / `'miter'` / `'normal'` / `0`                                                                             | —                                       | —             |
| **`node`**       | `shape`                                                         | `{ type: 'rectangle', params: { cornerRadius: '$radius.md' } }`                                                           | 圆角 `6` 矩形                           | 圆角 `6` 矩形 |
|                  | `style.fill`                                                    | `'transparent'`                                                                                                           | `transparent`                           | `transparent` |
|                  | `style.stroke`                                                  | `'$color.foreground.primary'`                                                                                             | `#09090b`                               | `#fafafa`     |
|                  | `style.strokeWidth`                                             | `'$stroke.normal'`                                                                                                        | `1`                                     | `1`           |
|                  | `style.textColor`                                               | `'$color.foreground.primary'`                                                                                             | `#09090b`                               | `#fafafa`     |
|                  | `style.font`                                                    | `{ family: '$font.sans' }`                                                                                                | 系统无衬线（字号取 `tokens.font.size`） | 同左          |
|                  | `layout`                                                        | `{ padding: { x: '$spacing.lg', y: '$spacing.md' }, margin: 0, textAlign: 'middle', textWrap: 'wrap' }`                   | 水平 `12` / 垂直 `8`                    | 同左          |
|                  | `label`                                                         | `{ position: 'top', placement: 'outside', align: 'middle', rotate: 'none', keepUpright: false, distance: '$spacing.lg' }` | 距离 `12`                               | 同左          |
| **`path`**       | `style.color`                                                   | `'$color.foreground.primary'`                                                                                             | `#09090b`                               | `#fafafa`     |
|                  | `style.strokeWidth`                                             | `'$stroke.normal'`                                                                                                        | `1`                                     | `1`           |
|                  | `style.fillRule`                                                | `'nonzero'`                                                                                                               | —                                       | —             |
|                  | `label`                                                         | `{ position: 'midway', positionMode: 'step', distance: '$spacing.sm', gap: '$spacing.sm', keepUpright: true }`            | 距离 `4` / 留白 `4`                     | 同左          |
|                  | `arrow`                                                         | `{ shape: 'stealth', scale: 1 }`                                                                                          | —                                       | —             |
|                  | `mark`                                                          | `{ shape: 'stealth', scale: 1, positionMode: 'length' }`                                                                  | —                                       | —             |

- 依赖同元素其他字段的条件默认（`Path.label.side` 随 `sloped`、`positionGeometry` 随 `positionMode`、`interrupt` 随宿主填充与 `side`，以及标签文字色继承宿主文字色/主色）不写入静态 `defaults`，继续由对应解析阶段按条件计算。

### 4. 级联优先级、`Scope.reset` 隔离、正交主色与描边语义

- **全链路级联优先级（低 → 高）**：
  `内置 defaults < 外部 theme.defaults < 内联 theme.defaults < 外层 Scope.defaults < 内层 Scope.defaults < 元素实例行内属性`
- **`Scope.defaults.reset` 仅重置 Scope 自身传递链路**：
  - 作用域继承状态独立维护 `theme`（含不可被 `reset` 清空的 `theme.defaults`）与 `scopeDefaults`（仅累积 Scope 链路自身的覆写），对外通过统一解析入口合并输出当前有效 `defaults`；
  - `reset: true` 或 `reset: ['node' | 'path']` 仅清空对应通道在 `scopeDefaults` 中累积的覆写，有效默认值自动回落到 `theme.defaults`（含内置 + 外部 + 内联），不会跌回无样式空白态。
- **正交字段独立级联与 `style.color` 语义**：
  - 所有视觉字段按上述层级逐字段独立覆盖，**不做跨字段隐式清空**；
  - `style.color` 专注两项职责：① 为数值混色权重（`[0, 1]`，如 `fill: 0.12`、`stroke: 1`）提供主色锚点；② 仅在对应颜色字段为 `undefined` 时作为缺省回退（例如 `Path` 描边、箭头、标记与路径标签）；
  - 因内置 `node.style` 已设定 `fill` / `stroke` / `textColor`，节点仅写 `color` 不会出现底色与文字同色不可见的事故；内置 `path.style` 设定 `color` 而省略 `stroke`，使 `<Path style={{ color }} />` 仍可一键同步着色线条与所有装饰。
- **描边开关统一与自定义路径保护**：
  - 内置 `stroke` 路径与 `Node` 行为统一：默认描边，关闭描边统一显式声明 `stroke: 'none'`；
  - 自定义 `PathDefinition`（如面状流带 `ribbon`）的 `isStrokeEnabled` 在默认值通道上仅看显式非 `'none'` 的 `stroke`（不因内置或主题默认值中的 `strokeWidth` 意外激活面状路径描边），路径实例自身显式声明非 `'none'` 的 `stroke` 或 `strokeWidth` 仍照常开启描边。

理由：

1. **单一真源与零隐式结构变更**：消除 React `<Layout rootScope>` 的隐式 `<Scope>` 包装后，JSX、Vanilla 与 JSON IR 的场景树结构完全同构，不再偏移顶层 `sourcePath`。
2. **开箱即用且明暗一致**：内置默认全部指向抽象 Token，用户与 LLM 无需编写样板样式即可产出可读、对齐当前明暗模式的图形，同时改一个 Token Seed 即可联动全局外观。
3. **心智模型正交无魔法**：逐字段级联、`Scope.reset` 仅作用于 Scope 链路、`arrow`/`mark` 通道解耦，使规则简洁可预测，降低 LLM 误判率。

## 基础数据结构与公开契约

### 1. 抽象默认样式与 `IRTheme` / `IRScope`

```ts
/** 路径沿线标记默认配置（不含必填 position） */
export type IRPathMarkDefault = Omit<IRPathMark, 'position'>;

/** 路径默认配置（较既有契约新增独立 mark 通道，arrow 仅服务端点箭头） */
export type IRPathDefault = {
  style?: IRPathStyle;
  cornerRadius?: IRCornerRadius;
  rotate?: number;
  scale?: IRPathScale;
  label?: IRPathLabelDefault;
  arrow?: IRArrowDetail;
  mark?: IRPathMarkDefault;
};

/** 通用图元默认样式契约（供 IRTheme.defaults 与 IRScope.defaults 复用） */
export type IRStyleDefaults = {
  style?: IRGraphicStyle;
  position?: IRPositionDefault;
  node?: IRNodeDefault;
  path?: IRPathDefault;
};

/** 作用域局部默认样式与继承屏障（由 IRStyleDefaults 扩展） */
export type IRScopeDefaults = IRStyleDefaults & {
  reset?: boolean | Array<StyleChannel>;
};

/** 顶层全局主题（新增 defaults） */
export type IRTheme = Readonly<{
  name?: string;
  mode?: ThemeMode;
  tokens?: IRThemeTokens;
  dark?: IRThemeTokens;
  defaults?: IRStyleDefaults;
}>;
```

- `NodeLabelConfigSchema.distance`、`PathLabelSchema.distance`、`PathLabelSchema.gap` 类型均由 `number | undefined` 升级为 `IRSpacingScalar | undefined`（`number | SpacingTokenRef`）。

### 2. `ThemeDefinition`、`CanonicalTheme` 与统一解析入口

```ts
/** 外部命名主题返回覆写（取代旧 ThemeTokenOverrides） */
export type ThemeOverrides = Readonly<{
  tokens?: IRThemeTokens;
  dark?: IRThemeTokens;
  defaults?: IRStyleDefaults;
}>;

export type ThemeDefinition = Readonly<{
  name: string;
  resolve: (context: ThemeResolveContext) => ThemeOverrides;
}>;

/** 已合并内置、外部与内联覆写的规范化默认样式通道（取代旧 MergedScopeDefaults） */
export type MergedStyleDefaults = {
  node?: {
    geometry: Omit<IRNodeDefault, 'style' | 'layout' | 'label'>;
    style: IRNodeStyle;
    layout: IRNodeLayout;
    label?: IRNodeLabelDefault;
  };
  path?: {
    geometry: Omit<IRPathDefault, 'style' | 'label' | 'arrow' | 'mark'>;
    style: IRPathStyle;
    label?: IRPathLabelDefault;
    arrow?: IRArrowDetail;
    mark?: IRPathMarkDefault;
  };
};

/** 全局唯一规范化主题（新增冻结后的根默认样式 defaults） */
export type CanonicalTheme = Readonly<{
  name?: string;
  mode: ThemeMode;
  tokens: CanonicalThemeTokens;
  defaults: MergedStyleDefaults;
}>;

/** 作用域继承态（分离全局 theme 与 Scope 链路覆写，对外暴露合并后的有效 defaults） */
export type CanonicalScopeInheritance = Readonly<{
  theme: CanonicalTheme;
  scopeDefaults: MergedStyleDefaults;
  defaults: MergedStyleDefaults;
}>;
```

- **统一解析函数签名**：
  - `resolveTheme(sparse: IRTheme | undefined, path?: PropertyPath, definitions?: ReadonlyMap<string, ThemeDefinition>): CanonicalTheme`（同步产出已合并的 `tokens` 与 `defaults`）；
  - `mergeStyleDefaults(base: MergedStyleDefaults | undefined, patch: IRStyleDefaults | undefined): MergedStyleDefaults`（按通道逐字段合并）；
  - `resolveScopeInheritance(scope: Pick<IRScope, 'defaults'>, parent?: CanonicalScopeInheritance): CanonicalScopeInheritance`（按 `reset` 仅清除 `parent.scopeDefaults` 对应通道，再与 `theme.defaults` 合并生成有效 `defaults`）；
  - `getDefaultCoreThemeDefaults(): MergedStyleDefaults`（返回冻结的 Core 内置默认样式通道）。

### 3. 移除与变更清单（跨包）

| 归属包               | 变更项                                                                               | 前后差异                                                                                                                            |
| :------------------- | :----------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| `@retikz/core`       | `StyleDefaultsSchema` / `IRStyleDefaults` / `MergedStyleDefaults` / `ThemeOverrides` | 新增抽象默认契约；移除旧名 `ThemeTokenOverrides` 与 `MergedScopeDefaults`                                                           |
| `@retikz/core`       | `IRPathDefault.mark` / `IRPathMarkDefault`                                           | 新增沿线标记独立默认通道；`path.arrow` 不再作用于 `marks`                                                                           |
| `@retikz/core`       | `NodeLabel.distance` / `PathLabel.distance` / `PathLabel.gap`                        | 由 `number` 升级为 `IRSpacingScalar`（支持 `$spacing.*`）                                                                           |
| `@retikz/core`       | `CanonicalTheme.defaults` / `CanonicalScopeInheritance.scopeDefaults`                | `resolveTheme` 统一产出 `defaults`，`resolveScopeInheritance` 隔离 `reset`                                                          |
| `@retikz/core`       | `Composite*Context.defaults`                                                         | 类型更新为 `MergedStyleDefaults`，始终反映 `theme.defaults + Scope.defaults` 有效结果                                               |
| `@retikz/reconciler` | `CompileOptions.labelDistance`                                                       | **删除**；统一由 `theme.defaults.node.label.distance`（内置 `'$spacing.lg'`）驱动                                                   |
| `@retikz/react`      | `LayoutProps.rootScope`                                                              | **删除**；同时移除隐式 `<Scope>` 包装与冗余 `mergeThemeOverlays` 封装，直接使用 `@retikz/core` 的 `mergeThemes` 递归合并 `defaults` |

## 行为、失败语义与兼容性

- **默认行为**：
  - `IRScene.theme` 省略时等价于 `{ mode: 'light' }`，应用内置 Light Token 与内置 `defaults`；切换 `mode: 'dark'` 时，内置 `defaults` 中的 `$color.*` 自动按暗色 Token 物化。
  - `theme.defaults` 中引用的 `$token` 在图元最终解析期按 `CanonicalTheme.tokens` 物化；若 `theme.defaults` 某字段被 `Scope.defaults` 或元素自身覆盖，以最终胜出值参与物化。
  - `Scope.defaults.reset: true` 重置 `node` 与 `path` 两个通道的 Scope 链路覆写；`reset: ['node']` 仅重置 `node` 通道，`path` 通道继续保留外层 Scope 覆写；两条通道均保留 `theme.defaults`。
  - 未显式声明 `label` / `arrow` / `marks` 的元素不会因 `defaults` 中存在对应通道而凭空生成装饰。
- **失败与诊断**：
  - `IRTheme.defaults`、`IRScope.defaults` 与 `ThemeDefinition.resolve` 返回的 `defaults` 均使用严格对象校验；在 `IRTheme.defaults` 中传入 `reset` 或未知键在入口立即 fail-loud；外部 `ThemeDefinition` 返回非法 `defaults` 在主题解析期抛出带精确 `fieldPath` 的 `RetikzCoreError(Contract)`。
  - `defaults` 中若引用非法 `$token`（如未定义 `$color.custom.*` 或越界 `$palette.*`），在图元消费该默认字段时抛出既有自愈诊断错误；若 `defaults` 中某字段为静态非法值（如负 `strokeWidth`、非法 `$spacing.xxl`），在入口 Schema 校验阶段直接拦截。
- **兼容性 / breaking**：
  - **破坏性变更（v0.6 breaking）**：
    - 裸 `Node` 与 `Path` 默认外观切换为 Token 驱动的新内置风格（`Node` 保持透明底 + `$color.foreground.primary` 描边 + `1px` 线宽 + `$radius.md` 圆角 + `12×8` 内边距 + `$font.sans`，`Path` 使用 `$color.foreground.primary` 主色 + `1px` 线宽）；
    - `Node.style.color` 不再隐式覆写已由低层 `defaults` 设定的 `fill` / `stroke` / `textColor`；
    - `Path` 沿线 `marks` 不再继承 `defaults.path.arrow`，改为继承 `defaults.path.mark`；
    - 移除 `CompileOptions.{fontSize,labelDistance,nodeDistance}`、`LayoutProps.rootScope`、`ThemeTokenOverrides` 与 `MergedScopeDefaults`，不保留兼容层或别名。
- **React / Vanilla 等价性**：
  - `@retikz/react`（`<Layout theme={{ defaults }} />` 与嵌套 `<ThemeProvider theme={{ defaults }} />`）与 `@retikz/vanilla`（`scene({ theme: { defaults } })`）共享同一 `IRTheme.defaults` 契约，不生成隐式 `<Scope>` 包装节点；相同输入在 React、Vanilla 与裸 JSON IR 下产出完全等价的 `IRScene` 与编译结果。
