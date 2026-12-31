---
description: 定义 $ 前缀点分路径 Token 引用语法、按值类型原语接入 IR 树、TS 静态类型与排 $ 误吞的 Zod/JSON Schema 校验、嵌套级联求值及可自愈诊断契约。
keywords: TokenRef、ColorTokenRef、SpacingTokenRef、RadiusTokenRef、StrokeTokenRef、ShadowTokenRef、FontTokenRef、静态类型校验、Schema 校验、可自愈诊断
---

# ADR-006：Token 引用语法、静态校验与嵌套解析语义

- 状态：Accepted
- 决策日期：2026-12-28
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[ADR-005：全局 Theme 顶层结构与抽象 Token 体系](./005-theme-structure-and-tokens.md)、[Core 绘图完备设计](../../architecture/core-drawing-complete.md)、[主题继承、上下文颜色与对比色](../settled/theme-colors.md)

## 背景与目标

[ADR-005](./005-theme-structure-and-tokens.md) 确立了 `IRScene.theme` 的单一顶层视觉入口与 7 个闭合抽象 Token 域（含 4 组嵌套颜色分类层级与单基准标量 Seed → 闭合封装档位推导），但尚未规定图元、`Scope.defaults` 及嵌套样式对象如何引用这些 Token、如何在 TypeScript 编译期与 JSON Schema 入口拦截错误引用，以及 Token 引用在多层 `Scope.defaults` 级联和派生计算（上下文颜色权重 `[0, 1]`、自动对比色 `contrast`）中的求值顺序。

本决策旨在：

- 定义与 `IRThemeTokens` 1:1 同构的 `$` 点分路径引用语法，消费 ADR-005 的闭合封装档位，不引入自由算术表达式；
- 通过值类型原语一次性打通 `Node`、`Path`、`Scope.defaults` 及所有嵌套子对象（`padding`、`font`、`shadow`、`gradient`、`pattern`、`label`、`text` 混排片段等）的 Token 引用能力；
- 建立 **TypeScript 静态校验 + Zod / JSON Schema 精确约束（显式排 `$` 防误吞）+ 编译期可自愈结构化诊断** 三层防线，同时保障人类作者与 LLM 调用方的正确性。

## 决策：采用按域隔离的 `$` 点分路径引用，按值类型原语接入并实施 TS / Schema / 诊断三层兜底

1. **统一 `$` 点分路径引用，禁止算术表达式微语法**：
   - IR 中引用 Token 统一采用 `$` 前缀 + 与 `CanonicalThemeTokens` 结构一致的点分路径（如 `"$color.foreground.primary"`、`"$palette.categorical.0"`、`"$spacing.md"`、`"$radius.md"`、`"$stroke.normal"`、`"$font.mono"`、`"$shadow.md"`）。
   - 不采用 CSS `var(--xxx)` 语法（避免点号/连字符转换与浏览器原生 CSS 变量语义混淆），也不引入 `"$spacing*3"`、`"$radius-2"` 或 `"$color/20"` 等算术/混合表达式；标量统一消费 ADR-005 派生出的闭合档位，颜色派生继续由既有 `opacity`、上下文色权重 `[0, 1]` 与 `textColor: 'contrast'` 正交承担，字号与缺省行高继续由既有 `WebFontSizePreset` / `rem` 挂接 `tokens.font.size` 与 `tokens.font.lineHeight` 完成。

2. **按「值类型原语」接入整棵 IR 树，消除同义双轨**：
   - Token 引用挂接在 6 个基础值原语契约上，而不按组件逐个枚举：
     - **颜色原语**：接受内置颜色 Token（4 组 13 键）、自定义颜色 Token（`$color.custom.<name>`）与色板索引 Token（`$palette.<name>.<index>`）；自动覆盖 `Node` / `Path` 的 `color` / `fill` / `stroke` / `textColor`、渐变 `stops[].color`、Pattern `color` / `background`、`DropShadow.color`、文本行/片段 `fill`、标签与箭头颜色；
     - **间距原语**：接受 `$spacing.<xs|sm|md|lg|xl>`；覆盖 `Node.layout.padding` / `margin`（含整体值与嵌套四边对象各分边）；
     - **圆角原语**：接受 `$radius.<none|sm|md|lg|full>`；覆盖矩形 / 菱形 / 多边形形状参数、边界形状引用、`Path` 与 `rectangle` 路径步骤的 `cornerRadius`（内置 Shape provider 的 `paramsSchema` 保持纯数值，由 Core 解析阶段在校验 provider 前完成圆角 Token 物化）；
     - **线宽原语**：接受 `$stroke.<thin|normal|thick>`；覆盖 `Node` / `Path` / `Node.label.pin` / 箭头与沿线标记 / 动画轨道 / Pattern 线条的 `strokeWidth`；
     - **字体族原语**：接受 `$font.<sans|serif|mono>`；覆盖 `Font.family`（含节点、标签、混排行/片段及 `CompositeLayoutContext.measureTextBlock`）；
     - **投影原语**：接受 `$shadow.<sm|md|lg|xl|2xl>`（整对象引用）或 `'none'`（显式关闭）或 `IRDropShadow` 对象；覆盖 `Node` / `Path` / `Node.label.pin` / 箭头与标记 / Pattern；**移除原有裸字符串 `ShadowPreset`（`'sm'`–`'2xl'`）**，避免 `'md'` 与 `'$shadow.md'` 形成双轨。
   - 同步允许 `IRThemeTokens.color` 内部使用颜色 Token 别名（`$color.*` 或 `$palette.<name>.<index>`）及 `IRThemeTokens.shadow.<tier>.color` 引用颜色 Token；别名展开统一在全部 light/dark/来源层叠完成后执行一次（附 DFS 环检测），确保暗色覆写穿透别名。

3. **TS 静态校验 + Zod / JSON Schema 排 `$` 防误吞**：
   - TypeScript 侧按域定义精确模板字面量联合类型（绝不混用宽泛 `TokenRef`），跨域误用（如在 `padding` 传入 `$color.*`）编译期直接报错；
   - 为避免 TS 中开放 `string` 吞掉颜色字面量拼写检查，将公开静态 CSS 颜色输入类型 `PlainCssColorValue` 收窄为模板字面量与标准关键字联合（hex / `rgb(...)` / `rgba(...)` / `hsl(...)` / `hsla(...)` / `oklch(...)` / `var(--...)` / 标准 CSS 命名色 / `'currentColor'` / `'none'` / `'transparent'`），与 `ColorTokenRef` 联合后，拼错的 `"$color.typo"` 在 TS 编译期即报错；Node 正文专用的 `'contrast'`（`NodeTextColor.Contrast`）通过 `TextVisualSchema.textColor` 的独立联合 `union([ContextualColorSchema, literal('contrast')])` 表达，不混入 `PlainCssColorValue`；
   - **Zod / JSON Schema 关键不变量**：普通 CSS 颜色分支与普通字体族分支采用单条可移植正则 `/^\s*[^$\s]/` 显式禁止空串及含前导空白的 `$` 开头字符串。任何 `$` 开头字符串强制进入对应域的 Token 引用分支（内置键直接导出精确 `enum`），并配合 Zod v4 自定义错误格式化输出拼写建议与合法键列表，彻底杜绝拼错的 `"$color.foregroud.primary"` 或 `" $color.typo"` 被普通字符串分支静默吞掉。

4. **多层嵌套级联与派生求值语义**：
   - 在 `IRScene.theme` → 多层 `IRScope.defaults` → 元素实例的级联过程中，**先完成属性级联（保留 `$token` 引用）再执行求值**；字面量与 `$token` 在覆盖优先级上完全平权，内层字面量可覆盖外层 `$token`，内层 `$token` 也可覆盖外层字面量；`Scope.defaults.reset` 照常按通道切断外层 `defaults` 继承。
   - 遇到依赖具体颜色值或几何布局的消费点（包括上下文色权重 `[0, 1]` 与 `tokens.color.background.base` 预合成、`textColor: 'contrast'` 自动对比色计算、以及间距/圆角/线宽/字体布局计算），在编译期读取 `CanonicalTheme.tokens` 物化为确定值（为后续 Reconciler 细粒度依赖追踪与 `Scene.tokens` 交接保持清晰分层；本 ADR 不改变当前 `Scene` 输出物化形态）。

理由：

1. **同时满足 TS 静态检查与 LLM Schema 兜底**：闭合派生档位 + 精确 `enum` + 普通字面量禁 `$` 开头，使绝大多数拼写错误和跨域错用在 TS 编译期和 Zod 入口即被拦截，不依赖运行时猜测。
2. **值类型原语接入保证全树一致性**：任何新增或嵌套的样式字段只要复用底层原子 Schema 即自动支持 Token，彻底避免组件级特判与遗漏。
3. **不留双轨、不造微语言**：以 `$shadow.*` 收口裸 `ShadowPreset`，以现有 `WebFontSizePreset` / `opacity` / `0.12` / `contrast` 承担字号与颜色派生，保持 DSL 极简与正交。

## 基础数据结构与公开契约

### 1. 按域隔离的 Token 引用类型

```ts
/** 合法内置颜色 Token 引用（与 ADR-005 4 组嵌套结构 1:1 对应） */
export type BuiltinColorTokenRef =
  | `$color.foreground.${'primary' | 'secondary' | 'muted' | 'subtle'}`
  | `$color.background.${'base' | 'surface' | 'subtle'}`
  | `$color.emphasis.${'primary' | 'secondary' | 'accent'}`
  | `$color.status.${'success' | 'warning' | 'error'}`;

/** 自定义颜色 Token 引用（对应 theme.tokens.color.custom） */
export type CustomColorTokenRef = `$color.custom.${string}`;

/** 色板按非负整数索引引用（对应 theme.tokens.palette.<name>[index]） */
export type PaletteColorTokenRef =
  | `$palette.${'categorical' | 'sequential' | 'diverging'}.${number}`
  | `$palette.${string}.${number}`;

/** 颜色域完整 Token 引用联合 */
export type ColorTokenRef = BuiltinColorTokenRef | CustomColorTokenRef | PaletteColorTokenRef;

/** 间距封装档位引用（对应 CanonicalSpacingScale） */
export type SpacingTokenRef = `$spacing.${'xs' | 'sm' | 'md' | 'lg' | 'xl'}`;

/** 圆角封装档位引用（对应 CanonicalRadiusScale） */
export type RadiusTokenRef = `$radius.${'none' | 'sm' | 'md' | 'lg' | 'full'}`;

/** 线宽封装档位引用（对应 CanonicalStrokeScale） */
export type StrokeTokenRef = `$stroke.${'thin' | 'normal' | 'thick'}`;

/** 字体族引用（对应 IRThemeFontTokens 字体族键） */
export type FontFamilyTokenRef = `$font.${'sans' | 'serif' | 'mono'}`;

/** 投影档位引用（对应 IRThemeShadowTokens） */
export type ShadowTokenRef = `$shadow.${'sm' | 'md' | 'lg' | 'xl' | '2xl'}`;
```

### 2. 受影响的值原语契约前后差异

| 原语 / 字段                                                                | 变更前（v0.5）                                            | 变更后（v0.6）                                                                                                                                                                                  |
| :------------------------------------------------------------------------- | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 颜色值（`CssColorValue` / `CssColorSchema`）                               | 任意非空 `string`                                         | `PlainCssColorValue \| ColorTokenRef`；Schema 中普通颜色分支使用 `/^\s*[^$\s]/` 禁止空串与 `$` 开头，所有 `$` 开头串强制走 `ColorTokenRef` 校验（内置精确 `enum` + 自定义色/色板索引格式）      |
| Node 文字色（`TextVisualSchema.textColor`）                                | `ContextualColorSchema`（`'contrast'` 依赖开放 `string`） | `union([ContextualColorSchema, literal(NodeTextColor.Contrast)])`（显式声明 `'contrast'`，同步暴露至 JSON Schema）                                                                              |
| 盒间距单边值（`BoxSpacingValueSchema` 及其四边字段）                       | `NonNegativeNumber`                                       | `NonNegativeNumber \| SpacingTokenRef`                                                                                                                                                          |
| 圆角半径（矩形 / 菱形 / 多边形形状、边界引用、`Path` 与 `rectangle` 步骤） | `NonNegativeNumber`                                       | `NonNegativeNumber \| RadiusTokenRef`（统一抽取为原子 `CornerRadiusSchema`）                                                                                                                    |
| 描边线宽（`StrokeWidthSchema`）                                            | `NonNegativeNumber`                                       | `NonNegativeNumber \| StrokeTokenRef`                                                                                                                                                           |
| 字体族（`FontFamilySchema`）                                               | 任意 `string`                                             | `FontFamilyTokenRef \| PlainFontFamilyValue`；Schema 中普通字体分支使用 `/^\s*[^$\s]/` 禁止 `$` 开头，所有 `$` 开头串强制命中 `FontFamilyTokenRef` 精确 `enum`                                  |
| 投影（`GraphicEffectsSchema.shadow`）                                      | `ShadowPreset ('none' \| 'sm'..'2xl') \| IRDropShadow`    | `'none' \| ShadowTokenRef \| IRDropShadow`；移除裸 `'sm'`–`'2xl'` 字符串简写及独立预设对象 `PresetDropShadowSchema`                                                                             |
| 字号与缺省行高（`FontSizeSchema` / 缺省 `lineHeight`）                     | 相对硬编码根字号 `16` 与倍率 `1.2`                        | `WebFontSizePreset` 与 `rem` 相对 `CanonicalTheme.tokens.font.size` 解析；缺省 `lineHeight` 按 `font.size × CanonicalTheme.tokens.font.lineHeight` 解析（已移除遗留 `CompileOptions.fontSize`） |

> `IRThemeTokens` 内部（`tokens` / `dark`）定义颜色时，额外允许引用同域 `ColorTokenRef` 作为别名（不允许引用色板之外的其他域，循环引用在解析期报错）。

### 3. 最小示例（嵌套结构 + 嵌套 Scope）

```json
{
  "type": "scene",
  "version": 1,
  "theme": { "mode": "dark" },
  "children": [
    {
      "type": "scope",
      "defaults": {
        "node": {
          "shape": { "type": "rectangle", "params": { "cornerRadius": "$radius.md" } },
          "style": {
            "fill": "$color.background.surface",
            "stroke": "$color.foreground.muted",
            "strokeWidth": "$stroke.normal",
            "textColor": "$color.foreground.primary",
            "font": { "family": "$font.sans", "size": "base" },
            "shadow": "$shadow.sm"
          },
          "layout": {
            "padding": { "x": "$spacing.lg", "y": "$spacing.md" }
          }
        }
      },
      "children": [
        {
          "type": "node",
          "id": "alert",
          "text": "Timeout",
          "style": {
            "color": "$color.status.error",
            "fill": 0.12,
            "stroke": "$color.status.error",
            "textColor": "contrast"
          }
        }
      ]
    }
  ]
}
```

## 行为、失败语义与兼容性

- **默认行为**：
  - 所有支持 Token 引用的值原语在级联完成后，由 Core 按当前全局 `CanonicalTheme.tokens` 解析为对应确定值（颜色串、数值、字体族字符串或投影规格），再进入几何计算、上下文色预合成、对比色计算与 Scene 发射。
  - 上下文色权重 `[0, 1]` 合成底色升级为使用当前 `CanonicalTheme.tokens.color.background.base`（而非硬编码 `#ffffff` / `#000000`），当底色为半透明或非静态颜色时 fail-loud；`$shadow.<tier>` 指向 `'none'` 时等效于关闭阴影。
  - 省略 `font.size` / `lineHeight` 或使用 `WebFontSizePreset` / `rem` 时，自动随 `tokens.font.size` / `tokens.font.lineHeight` 联动。
- **失败与诊断（面向 LLM 可自愈）**：
  - **入口 Schema 校验（静态拦截）**：
    - 任何 `$` 开头字符串均不得回退为普通颜色或普通字体串；拼写错误（如 `"$color.foregroud.primary"`、`$spacing.xxl`）或跨域引用（如 `padding: "$color.status.error"`）在 Zod 解析阶段即报错，并列出所属域的合法内置 Token 枚举。
    - `$palette.<name>.<index>` 索引必须为非负整数；非整数或负数索引在入口报错。
  - **编译期解析校验（动态拦截）**：
    - 引用未定义的 `$color.custom.<name>`、未定义的自定义色板名 `$palette.<custom>.<index>`、或色板索引超出当前数组长度（`index >= palette.length`）时，一律 **fail-loud**，不静默回退或取模循环。
    - `IRThemeTokens` 内部别名出现循环引用或指向未定义键时，编译期立即报错并给出引用环路径。
    - 所有 Token 相关错误须包含：**精确 IR 字段路径 + 原始非法引用 + 最接近合法候选（拼写建议）+ 当前域可用合法键列表**，支撑 LLM 单轮自愈。
- **兼容性 / breaking**：
  - **破坏性变更（v0.6 breaking）**：
    - 移除裸 `ShadowPreset` 字符串 `'sm'` / `'md'` / `'lg'` / `'xl'` / `'2xl'`，统一改用 `'$shadow.sm'`–`'$shadow.2xl'`（`'none'` 保留）；
    - 普通 CSS 颜色与字体族字符串禁止以 `$` 开头；
    - 公开静态 CSS 颜色 TS 类型收窄为结构化颜色字面量联合（不再裸放无约束 `string`）；
    - 上下文色权重 `[0, 1]` 的混合基色由硬编码纯白/纯黑改为 `tokens.color.background.base`。
- **React / Vanilla 等价性**：
  - `@retikz/react` 与 `@retikz/vanilla` 复用 Core 导出的同一套 Token 引用类型与 Schema；JSX props 与 Vanilla 输入中的 `style`、`layout`、`defaults` 均按同一契约接受 `$token` 引用并触发一致的编译期类型提示与运行时校验，不新增 adapter 专属转换语法。
