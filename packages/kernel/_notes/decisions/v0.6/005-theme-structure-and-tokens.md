---
description: 确立 IRScene.theme 单一顶层视觉入口与 7 个闭合抽象 Token 域设计（含 4 组嵌套颜色分类层级与单基准标量 Seed 推导），移除 IRScope.theme，明确明暗覆写叠加顺序。
keywords: IRTheme、IRThemeTokens、ThemeDefinition、CanonicalTheme、ThemeMode、IRScene、Design Token、色彩层级、Seed Token、暗色覆写
---

# ADR-005：全局 Theme 顶层结构与抽象 Token 体系

- 状态：Accepted
- 决策日期：2026-12-28
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[Core 绘图完备设计](../../architecture/core-drawing-complete.md)、[通用视觉主题设计](../../../../notes/architecture/visual-theme-design.md)、[主题继承、上下文颜色与对比色](../settled/theme-colors.md)

## 背景与目标

Kernel v0.5 的主题契约仅在 `IRScene.theme` 与 `IRScope.theme` 上持久化轻量选择器 `{ name?, mode? }`，Core 只产出极窄的 `CanonicalThemeColors`（4 个语义色 + 1 组分类调色板），既无法在 IR 中自包含声明整套视觉语言，也缺乏覆盖前景墨色层级、背景空间层级、强调色、字体、间距、圆角、线宽与投影的系统化抽象视觉变量；同时，多层 `IRScope.theme` 嵌套迫使编译与后续渲染层维护树状局部主题状态，放大了心智与增量更新复杂度。

本决策旨在：

- 确立面向 v0.6 的单一顶层视觉入口结构，消除跨顶层属性碎片化与多层 Scope 主题嵌套；
- 结合 Retikz 原生上下文色权重（`[0, 1]`）与自动对比色（`contrast`）能力，定义与图元及上层领域彻底解耦的抽象 `tokens` / `dark` 契约，对齐 CSS `:root` / `.dark` 层叠心智与主流单基准 Seed 推演模式；
- 为后续独立 ADR（`$token` 引用语法、`Scene.tokens` 物化出口、`theme.defaults` 图元默认、`theme.rules` 选择器与级联、Reconciler 三级失效分流）冻结稳定的顶层结构与 Token 数据基座。

## 决策：以 `IRScene.theme` 作为全局唯一视觉入口，定义 7 个闭合抽象 Token 域并移除 `IRScope.theme`

1. **单一顶层视觉入口与 `IRScope.theme` 移除**：
   - 视觉系统统一收口于 `IRScene.theme`，**移除 `IRScope.theme`**。全局视觉配置归 `IRScene.theme`，局部作用域覆盖统一归 `IRScope.defaults`（`defaults > theme`），不再维护多层 Scope 主题继承。
   - `IRScene.theme` 内部按「抽象视觉语义」与「图元绑定」物理分层：
     - **抽象层（本 ADR 冻结）**：`name?`、`mode?`、`tokens?`（默认 light 变量，对应 `:root`）、`dark?`（暗色覆写变量，对应 `.dark`）。
     - **图元绑定层（结构收口于此，具体契约由后续独立 ADR 冻结）**：`defaults?`（全局图元默认，复用 `ScopeDefaultsSchema` 语义并去除 `reset`）与 `rules?`（具名选择器规则）。本 ADR 不在 Schema 中提前写入无消费者的占位字段，待对应 ADR 冻结后直接接入 `IRScene.theme`。
   - 外部命名主题（`name`）与内联声明（`tokens` / `dark`）**允许叠加**，内联优先于外部，使同一份数据结构同时覆盖“纯外部引用”、“纯内联自包含”与“基于外部主题局部微调”三种用法。

2. **7 个闭合、图元无关且领域无关的抽象 Token 域**：
   - `tokens` 与 `dark` 共用同一稀疏结构 `IRThemeTokens`，顶层为严格闭合的 7 个基础域：`color`、`palette`、`font`、`spacing`、`radius`、`stroke`、`shadow`。
   - **不引入开放领域命名空间**（如 `plot.*`、`table.*`）：上层领域包（Plot / Chart / Table / Link / Lane / Standard）只消费抽象 `tokens`，保持与 Core 主题分层互补；若出现跨领域共享却无法表达的抽象视觉维度，则提炼领域无关语义补入 `tokens`，而不是把领域私有键塞入 Core。
   - **`color` 采用「4 大分类 × 层级（深浅/主次）」嵌套模型**：
     - `foreground`（4 级中性墨色对比度阶梯）：`primary`（正文/标题/主路径）→ `secondary`（刻度/注释/次要连线）→ `muted`（边框/表格线）→ `subtle`（网格线/参考辅助线）；
     - `background`（3 级空间纵深）：`base`（场景底层背景，避开 `canvas` 渲染术语冲突）→ `surface`（节点/卡片/面板/绘图区承载面）→ `subtle`（分组容器/表头/斑马纹等弱化面）；
     - `emphasis`（1 主 + 2 辅强调槽位）：`primary`（主题色）`secondary`（辅助对照色）`accent`（小面积高吸睛点缀色）；
     - `status`（3 态语义色）：`success`、`warning`、`error`；
     - `custom`（可选自定义语义色字典）：与 4 个内置严格子组隔离，避免同一层混放对象与颜色字符串。
     - 依托 Retikz 原生 `textColor: 'contrast'` 与 `[0, 1]` 上下文颜色权重，不再维护成对的 `*Foreground` 或 `50..900` 浅深变体。
   - **`palette` 承载领域无关的有序色板**：内置多包共用的 `categorical`、`sequential`、`diverging`（均为非空颜色数组），并允许域内扩展自定义具名色板。
   - **标量采用「单基准 Seed 定义 → 闭合封装档位消费」**：
     - 输入侧 `spacing`、`radius`、`stroke`（与 `font.size` 一致）均为单个高杠杆基准标量，修改 1 个值即可全局等比缩放；
     - 解析态 `CanonicalThemeTokens` 确定性展开为闭合封装档位表（`spacing`: `xs / sm / md / lg / xl`，`radius`: `none / sm / md / lg / full`，`stroke`: `thin / normal / thick`），供下游 `$token` 与 `CompositeContext` 直接消费，不引入通用算术表达式解析器，确保 TypeScript 模板类型与 JSON Schema `enum` 的静态可校验性。
     - 不拆分 Tailwind CSS utility 生成器带来的细碎命名空间（`text` / `fontWeight` / `leading` / `opacity`）；尚无消费者的动效域留待动画重构 ADR 评估。

3. **CSS 同构的明暗与来源层叠顺序**：
   - `mode` 缺省为 `'light'`。`tokens` 为默认（light）基线，`dark` 仅在 `mode === 'dark'` 时叠加。
   - 跨来源合并严格遵循 CSS `:root` / `.dark` 后声明覆盖规则：
     - `mode === 'light'`：`内置 tokens < 外部 tokens < 内联 tokens`
     - `mode === 'dark'`：`内置 tokens < 内置 dark < 外部 tokens < 外部 dark < 内联 tokens < 内联 dark`
   - 合并粒度按原子键浅覆写：`color` 的 4 个内置子组及 `custom` 逐键覆盖；`palette`、`font`、`shadow` 逐键覆盖（其中 `palette` 中的颜色数组整体替换，不做逐元素合并）；标量 Seed（`spacing`、`radius`、`stroke`）整体替换后统一重算封装档位。

理由：

1. **贴合二维绘图视觉规律与 Retikz 自身能力**：以「前景 4 级对比轴 + 背景 3 级纵深 + 1 主 2 辅 + 3 态」取代 Web 按钮式的 `*Foreground` 命名，并配合 Retikz 原生 `contrast` 与上下文色权重，角色零重叠且在明暗模式下含义恒定。
2. **Seed 定义 + 闭合档位消费兼顾杠杆与确定性**：改 1 个标量即可全局调控密度、圆角与线宽；消费端闭合档位避免算术表达式黑洞，同时满足 TS 静态检查与 LLM JSON Schema 约束。
3. **彻底解耦抽象视觉与图元/领域**：移除 `IRScope.theme` 后全局仅存一张解析后的 Token 表，为后续 `Scene.tokens` 全局单表与 O(1) 换肤奠定最简结构；拒绝领域命名空间进入 `tokens` 守住 Core 不感知领域包的长期边界。

## 基础数据结构与公开契约

### 1. `IRScene` 与 `IRScope` 变更

- `IRScene.theme`：保留可选入口，类型升级为新版 `IRTheme`（取代旧 `{ name?, mode? }`）。
- `IRScope.theme`：**删除**。局部样式覆盖统一通过既有 `IRScope.defaults` 表达。
- `CompositeStructureContext` / `CompositeLayoutContext` / `CompositeOutputContext`：同步**移除 `withTheme`**，并将 `withScope`（及对应重放/槽位 Scope 声明）收窄为 `Pick<IRScopeProperties, 'defaults'>`，保持单一全局 `CanonicalTheme` 语义一致。

### 2. `IRTheme` 与 `IRThemeTokens`

```ts
/** 主题明暗模式（保留既有闭合枚举） */
export type ThemeMode = 'light' | 'dark';

/** 前景色（墨色）：由强到弱 4 级对比度阶梯 */
export type IRThemeForegroundColors = Readonly<{
  /** L1 最强：正文、标题、主路径、坐标轴主线 */
  primary?: CssColorValue;
  /** L2 次强：副标题、刻度标签、注释文字、次要连线 */
  secondary?: CssColorValue;
  /** L3 弱：节点边框、卡片轮廓、表格分隔线 */
  muted?: CssColorValue;
  /** L4 极弱：网格线、参考辅助线 */
  subtle?: CssColorValue;
}>;

/** 背景色：由底到局部 3 级空间纵深 */
export type IRThemeBackgroundColors = Readonly<{
  /** 场景最底层背景色 */
  base?: CssColorValue;
  /** 节点、卡片、面板与绘图区承载面底色 */
  surface?: CssColorValue;
  /** 分组容器、表头、斑马纹等弱化面底色 */
  subtle?: CssColorValue;
}>;

/** 主次强调色：1 个主题色 + 2 个辅助色 */
export type IRThemeEmphasisColors = Readonly<{
  /** 主题色（核心视觉焦点） */
  primary?: CssColorValue;
  /** 辅助色（次要分支、对照系列） */
  secondary?: CssColorValue;
  /** 点缀色（小面积高吸睛标注与 Callout） */
  accent?: CssColorValue;
}>;

/** 状态语义色 */
export type IRThemeStatusColors = Readonly<{
  success?: CssColorValue;
  warning?: CssColorValue;
  error?: CssColorValue;
}>;

/** 语义颜色域：4 个闭合内置分类子组 + 可选独立自定义色字典 */
export type IRThemeColorTokens = Readonly<{
  foreground?: IRThemeForegroundColors;
  background?: IRThemeBackgroundColors;
  emphasis?: IRThemeEmphasisColors;
  status?: IRThemeStatusColors;
  /** 域内允许扩展的自定义语义色，与内置 4 组隔离以保持类型均一；键须匹配 `/^[^\s.$]+$/` */
  custom?: Readonly<Record<string, CssColorValue>>;
}>;

/** 具名色板域：领域无关的有序静态颜色数组集合；自定义色板键须匹配 `/^[^\s.$]+$/` */
export type IRThemePaletteTokens = Readonly<{
  /** 多序列分类色板（非空静态颜色数组，不含 `$` 引用） */
  categorical?: NonEmptyReadonlyArray<PlainCssColorValue>;
  /** 连续色阶（非空静态颜色数组，至少 2 色） */
  sequential?: NonEmptyReadonlyArray<PlainCssColorValue>;
  /** 发散色阶（非空静态颜色数组，至少 2 色） */
  diverging?: NonEmptyReadonlyArray<PlainCssColorValue>;
  /** 域内允许扩展的自定义具名色板 */
  [customName: string]: NonEmptyReadonlyArray<PlainCssColorValue> | undefined;
}>;

/** 字体与基准排版标量域（字体族为普通静态字体字符串，不含 `$` 引用） */
export type IRThemeFontTokens = Readonly<{
  /** 无衬线字体族 */
  sans?: PlainFontFamilyValue;
  /** 衬线字体族 */
  serif?: PlainFontFamilyValue;
  /** 等宽字体族 */
  mono?: PlainFontFamilyValue;
  /** 基准字号 Seed（user units，> 0），驱动字号刻度等比缩放 */
  size?: number;
  /** 基准行高倍率（> 0），用于缺省 lineHeight 推导 */
  lineHeight?: number;
}>;

/** 投影档位域（仅允许显式双轴偏移投影或 `'none'`；`color` 允许引用颜色 Token） */
export type IRThemeShadowTokens = Readonly<{
  sm?: IRDropShadow | 'none';
  md?: IRDropShadow | 'none';
  lg?: IRDropShadow | 'none';
  xl?: IRDropShadow | 'none';
  '2xl'?: IRDropShadow | 'none';
}>;

/** 闭合的 7 大抽象视觉 Token 域（tokens 与 dark 共用此稀疏契约） */
export type IRThemeTokens = Readonly<{
  color?: IRThemeColorTokens;
  palette?: IRThemePaletteTokens;
  font?: IRThemeFontTokens;
  /** 基准间距步长 Seed（user units，> 0），解析后派生 xs/sm/md/lg/xl 档位 */
  spacing?: number;
  /** 基准圆角半径 Seed（user units，>= 0），解析后派生 none/sm/md/lg/full 档位 */
  radius?: number;
  /** 基准描边线宽 Seed（user units，> 0），解析后派生 thin/normal/thick 档位 */
  stroke?: number;
  shadow?: IRThemeShadowTokens;
}>;

/** 顶层全局主题配置（挂在 IRScene.theme；defaults / rules 由后续独立 ADR 扩入） */
export type IRTheme = Readonly<{
  /** 外部已注册主题名称，省略时使用 Core 内置默认基线 */
  name?: ThemeName;
  /** 明暗模式，省略时默认为 'light' */
  mode?: ThemeMode;
  /** 内联默认（light）抽象 Token 覆写 */
  tokens?: IRThemeTokens;
  /** 内联暗色（dark）抽象 Token 覆写，仅在 mode === 'dark' 时叠加 */
  dark?: IRThemeTokens;
}>;
```

### 3. 外部 `ThemeDefinition` 与解析态 `CanonicalTheme`

变更前（v0.5）：

- `ThemeDefinition = { name: string; resolve: (ctx: { mode }) => { semantic?, categorical? } }`
- `CanonicalTheme = { name?: ThemeName; mode: ThemeMode; colors: { semantic: CoreSemanticColors; categorical: NonEmptyReadonlyArray<CssColorValue> } }`

变更后（v0.6）：

```ts
/** 运行时主题解析产出，与 IRScene.theme 的抽象层同构 */
export type ThemeTokenOverrides = Readonly<{
  tokens?: IRThemeTokens;
  dark?: IRThemeTokens;
}>;

/** 可注册的外部主题定义 */
export type ThemeDefinition = Readonly<{
  name: string;
  /** 返回相对 Core 内置基线的稀疏 tokens / dark 覆写 */
  resolve: (context: ThemeResolveContext) => ThemeTokenOverrides;
}>;

export const defineTheme = (definition: ThemeDefinition): ThemeDefinition => definition;

/** 由单基准 Seed 推导出的只读封装档位表 */
export type CanonicalSpacingScale = Readonly<{
  base: number;
  xs: number; // 0.5x
  sm: number; // 1x
  md: number; // 2x
  lg: number; // 3x
  xl: number; // 4x
}>;

export type CanonicalRadiusScale = Readonly<{
  base: number;
  none: 0;
  sm: number; // 0.5x
  md: number; // 1x
  lg: number; // 1.5x
  full: number;
}>;

export type CanonicalStrokeScale = Readonly<{
  base: number;
  thin: number; // 0.5x
  normal: number; // 1x
  thick: number; // 1.5x
}>;

/** 编译期全局唯一的完整只读解析态主题（挂于 CompositeContext.theme 等内部消费面） */
export type CanonicalTheme = Readonly<{
  name?: ThemeName;
  mode: ThemeMode;
  /** 已按内置 < 外部 < 内联与 mode 层叠完备、并将标量 Seed 展开为档位后的只读 Token 集 */
  tokens: CanonicalThemeTokens;
}>;
```

- `CanonicalThemeTokens` 保证 `color` 的 4 个内置子组全部键、`palette`（`categorical`、`sequential`、`diverging` 及自定义色板）、`font` 全部键、`spacing`（`CanonicalSpacingScale`）、`radius`（`CanonicalRadiusScale`）、`stroke`（`CanonicalStrokeScale`）与 `shadow` 全部档位均具备确定值；`color.custom` 为只读记录（缺省为空对象）。
- 移除旧 `CoreSemanticColors`、`CanonicalThemeColors` 与 `ThemeColorOverrides` 窄契约，由 `CanonicalTheme.tokens` 统一承载。

### 4. 最小 IR 示例

外部命名主题 + 局部微调：

```json
{
  "type": "scene",
  "version": 1,
  "theme": {
    "name": "academic",
    "mode": "dark",
    "tokens": {
      "radius": 0,
      "color": { "emphasis": { "primary": "#3b82f6" } }
    }
  },
  "children": []
}
```

纯内联自包含主题（类似 CSS `:root` + `.dark`）：

```json
{
  "type": "scene",
  "version": 1,
  "theme": {
    "mode": "dark",
    "tokens": {
      "color": {
        "foreground": { "primary": "#09090b", "secondary": "#52525b", "muted": "#a1a1aa", "subtle": "#e4e4e7" },
        "background": { "base": "#ffffff", "surface": "#fafafa", "subtle": "#f4f4f5" },
        "emphasis": { "primary": "#2563eb", "secondary": "#0891b2", "accent": "#f59e0b" }
      },
      "spacing": 4,
      "radius": 6,
      "stroke": 1.5
    },
    "dark": {
      "color": {
        "foreground": { "primary": "#fafafa", "secondary": "#a1a1aa", "muted": "#52525b", "subtle": "#27272a" },
        "background": { "base": "#09090b", "surface": "#18181b", "subtle": "#27272a" }
      }
    }
  },
  "children": []
}
```

## 行为、失败语义与兼容性

- **默认行为**：
  - `IRScene.theme` 省略时等价于 `{ mode: 'light' }`，使用 Core 内置中性明暗基线填充完整 `CanonicalThemeTokens`。
  - `tokens` 或 `dark` 中省略的域、子组与键沿用低优先级层的值；空对象 `{}` 视为无覆写。
  - `mode === 'light'` 时，内联与外部的 `dark` 字段仍须通过 Schema 校验（确保同一份主题在切到 `dark` 前即暴露格式错误），但不参与最终值计算。
  - 标量 Seed（`spacing` / `radius` / `stroke`）在完成全部来源层叠后，统一按固定倍率派生为只读封装档位；`radius === 0` 时 `sm / md / lg` 均派生为 `0`（`none` 恒为 `0`）。
  - 本 ADR 仅确立 `IRTheme` / `CanonicalTheme` 的结构与解析契约，不隐式改变既有裸 Core Node / Path 的默认绘制外观（`$token` 引用语法与图元默认绑定由后续独立 ADR 冻结）。
- **失败与诊断**：
  - `IRTheme`、`IRThemeTokens`、`IRThemeColorTokens` 及其 4 个内置子组、`IRThemeFontTokens`、`IRThemeShadowTokens` 均使用严格对象校验，未知顶层字段或拼错的内置键在 IR 入口立即 fail-loud。
  - 标量域非法值（`spacing <= 0`、`font.size <= 0`、`font.lineHeight <= 0`、`stroke <= 0`、`radius < 0`）、空 `palette.categorical` 或少于 2 色的 `sequential` / `diverging`、空白颜色/字体字符串在入口或 `ThemeDefinition` 解析校验时立即报错。
  - `theme.name` 引用未注册的外部主题时继续 fail-loud，不静默回退到内置默认基线。
  - `IRScope` 传入 `theme` 字段视为未知字段，在入口 Schema 校验直接报错。
- **兼容性 / breaking**：
  - **破坏性变更（v0.6 breaking）**：
    - 移除 `IRScope.theme` 及嵌套 Scope 主题继承；
    - 变更 `ThemeDefinition.resolve` 返回结构（由 `{ semantic?, categorical? }` 变为 `{ tokens?, dark? }`，后续 ADR-007/008 进一步扩展为 `ThemeOverrides`）与 `CanonicalTheme` 结构（由 `colors: { semantic, categorical }` 变为 `tokens: CanonicalThemeTokens`）；
    - 移除 `CoreSemanticColors`、`CanonicalThemeColors`、`ThemeColorOverrides` 旧类型，不保留别名或双轨兼容。
  - 上层领域包（Standard / Plot / Chart / Table / Link / Lane）在适配 v0.6 Core 时切换读取 `context.theme.tokens`。
- **React / Vanilla 等价性**：
  - `@retikz/react`（`<Layout theme={...}>`）与 `@retikz/vanilla`（Scene 根输入 `theme`）统一透传新版 `IRTheme`，同步移除 `<Scope theme={...}>` 与 Vanilla Scope `theme` 字段；两端共享同一输入形态与 `themeDefinitions` 注入契约，不新增 adapter 专属默认值或平行解析逻辑。
