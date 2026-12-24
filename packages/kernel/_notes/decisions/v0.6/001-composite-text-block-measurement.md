---
description: 在 Core 与 CompositeLayoutContext 上提供无槽位、零副作用的文本块排版测量契约，供几何求解型复合组件复用宿主文本测量与作用域继承。
keywords: CompositeLayoutContext、measureTextBlock、TextBlockMeasurer、InputTextBlockMeasurement、TextBlockMetrics、TextBlockMeasureContext、IRTextBlock、IRTextFlow、文本块测量、Composite
---

# ADR-001：复合组件无槽位文本块测量契约

- 状态：Accepted
- 决策日期：2026-12-21
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[Core 绘图完备设计](../../architecture/core-drawing-complete.md)、[领域组合与嵌入](../settled/compile-composite.md)、[文本测量与字体尺寸](../settled/text-layout.md)

## 背景与目标

`CompositeLayoutContext` 当前围绕「声明持久子槽位（`getOrCreateChild`）→ 探测协商（`tryMeasureChild` / `tryLayoutChild`）→ 正式放置（`placeChild`）」建立容器布局模型，适用于 Flex、Grid、Legend、Table 等在布局前已有稳定子项树的复合组件。

但另一类几何求解型复合组件（如 `@retikz/plot` 的坐标系与坐标轴布局，以及后续的标签防重叠与边标签避让）需要在**尚未形成最终子项树之前**，反复查询候选文本块在当前宿主编译环境下的逻辑宽高，以反推绘图区留白、极坐标半径、自动旋转角度、重叠隐藏和边界收敛。现有能力存在明确断层：

1. Core 的底层 `TextMeasurer`（`measureText(text, font)`）仅测单段纯字符串，不包含 `IRTextBlock` 多行/富文本分段、内联 TeX 公式降级、自动折行、行高、溢出策略及 `scope.defaults` 字体继承；若由上层直接消费，会迫使上层复制 Core 文本排版引擎。
2. 复用 `getOrCreateChild` + `tryMeasureChild` / `tryLayoutChild` 则必须为每条临时候选文本注册永不 `placeChild` 的幽灵子槽位，既污染复合组件槽位表并使增量布局复用失效，又迫使上层构造剥离外框的假 `IRNode` 与私有包装类型（如 `@retikz/plot` 的 `PlotLabelMeasure`）。

本决策旨在为 `@retikz/core` 与 `@retikz/reconciler` 补齐无槽位、零副作用的文本块测量契约，消除上层私有文本探针包装，并使查询尺寸与 Core 正式节点正文逻辑排版保持一致。

## 决策：在 Core 与 CompositeLayoutContext 上提供无槽位文本块测量契约

由 `@retikz/core` 拥有纯文本块测量的公开契约与原子测量阶段 `measureTextBlock(input, context)`；由 `@retikz/reconciler` 在 `CompositeLayoutContext` 上绑定同语义的 `measureTextBlock(input)` 方法，供所有复合组件在 `layout` 阶段以纯查询方式调用。

上层消费方（如 `@retikz/plot` 的 `CoordinateDefinitionResolveContext` 与 `GuideContext`）直接消费 Core 公开的 `TextBlockMeasurer` 契约，移除私有文本探针包装。

理由：

1. **语义单一真源**：文本块字体解析（数字、Web 预设、`rem` / `em`）、多行与混排片段、内联 TeX 降级、自动折行、行高与溢出截断全部归属 `@retikz/core`；由 Core 提供单一测量入口可保证查询尺寸与正式编译渲染的 `IRNode` 正文逻辑排版遵循同一规则。
2. **保护复合组件增量与槽位模型**：文本块测量只读当前编译环境与作用域继承，不声明 `CompositeChildHandle`、不写入子槽位或测量因果证据、不使复合组件增量布局复用失效，与三阶段协议（`prepare` / `layout` / `compose`）及增量缓存解耦。
3. **跨包契约收敛**：`TextBlockMeasurer` 成为 `@retikz/core` 公开能力契约，既满足 `@retikz/plot` 的坐标系与引导组件扩展上下文，也可直接服务后续的标注避让与 Diagram 标签布局，且单元测试可直接消费 Core 原子入口而无需整图编译探针。

## 基础数据结构与公开契约

### 1. `@retikz/core` 新增公开类型与原子阶段

公开导出既有共享文本流类型 `IRTextFlow`（`{ textWrap?: 'wrap' | 'nowrap'; textOverflow?: { mode: 'clip' | 'trim' | 'ellipsis'; maxLines?: number } }`），并新增以下文本块测量契约与原子入口：

```ts
/** 复合组件或原子阶段进行无槽位文本块测量的输入 */
export type InputTextBlockMeasurement = Readonly<
  IRTextFlow & {
    /** 待测量的纯文本、多行文本或图文公式混排块 */
    text: IRTextBlock;
    /** 块级字体覆盖；省略字段继承当前作用域默认节点字体，并按根字号解析相对单位 */
    font?: IRFont;
    /** 显式行高（user units）；省略时继承当前作用域默认节点行高，仍省略时回退为有效字号的 1.2 倍 */
    lineHeight?: number;
    /** 自动折行与溢出处理的宽度上限（user units）；省略时继承当前作用域默认节点宽度上限 */
    maxTextWidth?: number;
  }
>;

/** 文本块排版后的未旋转逻辑尺寸 */
export type TextBlockMetrics = Readonly<{
  /** 排版后文本块逻辑宽度（user units） */
  width: number;
  /** 排版后文本块逻辑高度（user units） */
  height: number;
}>;

/** 在既定编译环境与作用域继承下测量文本块逻辑尺寸的纯查询函数 */
export type TextBlockMeasurer = (input: InputTextBlockMeasurement) => TextBlockMetrics;

/** 原子文本块测量阶段所需的宿主测量、公式降级与作用域默认上下文 */
export type TextBlockMeasureContext = Readonly<{
  /** 底层单段纯文本测量函数 */
  measureText: TextMeasurer;
  /** 可选 LaTeX 行内公式降级函数；省略时不解析 `$...$` 简写并跳过公式片段 */
  lowerTex?: TexLowerer;
  /** 字号预设与 `rem` 的基准字号；省略时使用 `DEFAULT_FONT_SIZE` */
  rootFontSize?: number;
  /** 当前作用域合并后的默认值；仅消费其中的 `node.style.font` 与 `node.layout` 文本排版字段 */
  scopeDefaults?: MergedScopeDefaults;
}>;

/** 按 Core 文本解析与排版语义无副作用测量文本块的逻辑宽高 */
export declare const measureTextBlock: (
  input: InputTextBlockMeasurement,
  context: TextBlockMeasureContext,
) => TextBlockMetrics;
```

各字段与契约边界：

- `InputTextBlockMeasurement.text`：必填，`IRTextBlock`。接受普通字符串（含硬换行与 `$...$` / `$$...$$` 行内公式简写）或非空 `IRLine` 数组（含带样式行与图文公式混排行）。行或片段上携带的颜色（`fill`）与透明度（`opacity`）不参与颜色解析，测量时按视觉中性忽略。
- `InputTextBlockMeasurement.font`：可选，`IRFont`。先与 `scopeDefaults?.node?.style.font` 逐字段合并原始字段，再按以下字号基准解析为有效 `TextFont`（与 Core 节点正文解析一致）：
  - 块级字号：预设与 `rem` 相对 `rootFontSize`，块级 `em` 同样相对 `rootFontSize`（不以 `scopeDefaults.node.style.font.size` 作为二次基数）；
  - 行级字号：`em` 相对已解析的块级字号，预设与 `rem` 相对 `rootFontSize`；
  - 片段级字号及行内公式 `fontSize`：`em` 相对已解析的行级字号，预设与 `rem` 相对 `rootFontSize`。
- `InputTextBlockMeasurement.lineHeight`：可选，正有限数（user units）。缺省继承 `scopeDefaults?.node?.layout.lineHeight`，仍缺省时按有效块字号的 `1.2` 倍计算。
- `InputTextBlockMeasurement.maxTextWidth`：可选，正有限数（user units）。缺省继承 `scopeDefaults?.node?.layout.maxTextWidth`，仍缺省表示无自动折行宽度上限。
- `InputTextBlockMeasurement.textWrap`：可选，`'wrap' | 'nowrap'`。缺省继承 `scopeDefaults?.node?.layout.textWrap`，仍缺省时为 `'wrap'`。
- `InputTextBlockMeasurement.textOverflow`：可选，`{ mode: 'clip' | 'trim' | 'ellipsis'; maxLines?: number }`。缺省继承 `scopeDefaults?.node?.layout.textOverflow`，仍缺省表示不裁切/截断。
- `InputTextBlockMeasurement` 有意不包含不影响块宽高的 `textAlign`，也不包含节点盒模型与几何变换字段（`padding`、`margin`、`minimumSize`、`shape`、`scale`、`rotate`、`stroke`、`fill`）；调用方基于未旋转 `TextBlockMetrics` 自行计算旋转投影或几何定位。

### 2. `CompositeLayoutContext` 变更（`@retikz/core` 契约、`@retikz/reconciler` 实现）

变更前：`CompositeLayoutContext` 仅暴露基于 `CompositeChildHandle` 的 `tryMeasureChild` / `tryLayoutChild` / `tryMeasureVisualBounds` 等子项探测方法，不包含无槽位文本块测量能力。

变更后：`CompositeLayoutContext` 新增只读方法（不添加到 `CompositeStructureContext` 与 `CompositeOutputContext`）：

```ts
export type CompositeLayoutContext = Omit<CompositeStructureContext, 'withScope' | 'withTheme'> &
  Readonly<{
    // ...既有成员保持不变
    /** 在当前编译环境与作用域继承下无副作用测量文本块逻辑尺寸，不注册子项槽位 */
    measureTextBlock: TextBlockMeasurer;
  }>;
```

通过 `context.withScope(...)` 或 `context.withTheme(...)` 派生的 `CompositeLayoutContext`，其 `measureTextBlock` 自动绑定派生后的作用域默认值继承链。

### 3. `@retikz/plot` 公开契约适配（前后差异）

- **变更**：
  - `CoordinateDefinitionResolveContext.textMeasurer`：由旧私有签名 `(node: IRNode, fontSize: number) => Pick<BoundsRect, 'width' | 'height'>` 变更为 `@retikz/core` 公开类型 `TextBlockMeasurer`。
  - `GuideContext.textMeasurer`：由旧私有签名变更为 `@retikz/core` 公开类型 `TextBlockMeasurer`。
  - 两者语义仍表示「当前 Core 编译环境的文本块测量函数」，调用方直接传入 `InputTextBlockMeasurement`（字号通过 `font.size` 表达，不再额外传独立 `fontSize` 参数）。

## 行为、失败语义与兼容性

- **默认行为与正文等价边界**：
  - 在相同宿主 `measureText`、`lowerTex`、`rootFontSize`、作用域默认节点文本配置及**相同有效正文宽度预算**（即正式 `IRNode` 未受 `layout.width` 或父级 `exact` / `range` 提案进一步收窄正文宽度）下，`measureTextBlock(input)` 返回的逻辑 `{ width, height }` 与编译一个零 `padding`、零 `margin`、零 `minimumSize`、无旋转、无缩放的同正文 `IRNode` 正文逻辑尺寸一致。
  - **已知视觉通道边界**：因 `measureTextBlock` 不解析上下文颜色与透明度（按视觉中性处理 `fill` / `opacity`），当 `textOverflow.mode === 'ellipsis'` 且被截断的末尾片段与所在行存在不同 `fill` / `opacity`、同时宿主 `measureText` 对 `tail + '…'` 存在非线性字距（kerning）时，`measureTextBlock` 会将 `…` 与同字体末尾片段合并测量，而正式 `IRNode` 为保留独立绘制样式会将 `…` 分段测量，两者可能产生细微字距差异；本 ADR 不改变正式 `IRNode` 的省略号分段语义。
  - 空字符串 `''` 按单空行排版语义返回 `{ width: 0, height: Math.max(effectiveLineHeight, effectiveFontSize) }`，与 Core 逻辑正文排版一致。
  - 仅消费 `scopeDefaults.node` 的文本排版继承通道（`style.font`、`layout.lineHeight`、`layout.maxTextWidth`、`layout.textWrap`、`layout.textOverflow`），不受 `node` 几何与绘制默认（`shape`、`padding`、`margin`、`minimumSize`、`scale`、`rotate`、`fill`、`stroke`、`color`、`textColor`、`opacity`）干扰。
  - 纯查询语义：不修改输入对象，不注册子槽位，不消费放置权，不写入外部名称读取依赖，不使复合组件增量布局复用失效。
- **失败、恢复边界与诊断**：
  - **静默探测诊断**：与 `tryMeasureChild` 的无副作用测量语义一致，`measureTextBlock` 不向编译诊断收集器发射 warning（未闭合 `$` 分隔符按纯文本回退；缺少 `lowerTex` 或 `lowerTex` 返回 `null` 时静默跳过该公式片段），避免试算与被隐藏候选标签产生重复或误报诊断；实际保留并输出的 `IRNode` 在正式编译阶段照常发出诊断。
  - **上下文失效**：在 `layout` 回调生命周期之外调用 `CompositeLayoutContext.measureTextBlock`，抛出 `RetikzCoreError`（`code: RetikzCoreErrorCode.ContractViolation`，不可由外层布局试算恢复，与同上下文其他方法一致）。
  - **非法输入 fail-loud**：以下输入抛出 `RetikzCoreError`（`code: RetikzCoreErrorCode.Resolve`），不静默回退为 `NaN` 或负尺寸：
    - 空行数组 `text: []`；
    - 非正或非有限 `lineHeight` / `maxTextWidth` / `rootFontSize`；
    - 非正或非整数 `textOverflow.maxLines`；
    - 无法解析、或解析换算后非正/非有限的块级、行级、片段级或行内公式 `font.size`。
  - **宿主普通异常与提供者违约分离**：
    - 宿主 `measureText` 或 `lowerTex` 抛出普通执行异常时，直接向调用方透传原始异常，不包装为致命 `ContractViolation`；若调用发生在父复合组件的 `tryMeasureChild` / `tryLayoutChild` 探测回调中，仍保持可恢复（与既有布局探测恢复语义一致）。
    - 宿主 `measureText` 返回非法度量（非有限或负的 `width` / `height` / `ascent` / `descent`、溢出 `ascent + descent`、或反射 getter 抛错）或最终排版尺寸非有限/为负时，抛出 `RetikzCoreError`（`code: RetikzCoreErrorCode.ContractViolation`，致命且不可恢复，反射异常保留原始 `cause`）。
    - 宿主 `lowerTex` 返回 `null` 视为公式不可解析并静默跳过该片段；返回非法结构（非 JSON 可序列化、非有限/负的 `width` / `height` / `depth`、`depth > height`、负 `paths[i].strokeWidth` 或反射 getter 抛错）时，抛出 `RetikzCoreError`（`code: RetikzCoreErrorCode.ContractViolation`，致命且不可恢复，反射异常保留原始 `cause`），与既有公式降级校验范围完全一致。
- **兼容性 / breaking**：
  - `@retikz/core`：`CompositeLayoutContext` 新增必填成员 `measureTextBlock`（对自建 `CompositeLayoutContext` mock 的测试/基准代码属于源码级 breaking；对经官方 Reconciler 运行的复合组件完全兼容）。新增类型、`IRTextFlow` 导出与 `measureTextBlock` 函数均为增量扩展。
  - `@retikz/plot`：
    - **签名变更**：`CoordinateDefinitionResolveContext.textMeasurer` 与 `GuideContext.textMeasurer` 切换为 `TextBlockMeasurer`；处于 0.x 阶段直接替换，不保留旧名别名或兼容包装。
    - **行为变化（视觉包络 → 逻辑尺寸）**：旧测量路径读取编译后的视觉包络并接受省略 `text` 的 `IRNode`；切换后 `text` 为必填（调用方对无正文节点直接跳过测量），显式空串 `''` 占用逻辑行高，且无字形路径（`paths: []`）但具正逻辑尺寸的 TeX 公式也会贡献逻辑宽高并参与标签旋转、隐藏与留白。此外，Plot 传递给坐标系与引导组件的 `textMeasurer` 绑定在 Plot 复合组件入口作用域；若自定义坐标系在生成的嵌套 `IRScope` 上额外覆写节点字体或文本宽度默认，需在对应节点显式携带有效字体与排版字段或由所属复合组件派生 `withScope` 后测量。
- **React / Vanilla 等价性**：
  - 不涉及新增 authoring IR 或 JSX props。React、Vanilla、SSR 与独立 Plot 下沉均经同一 `SceneReconciler` 注入 `CompileOptions.measureText` / `lowerTex` 并向复合组件提供 `CompositeLayoutContext.measureTextBlock`，各宿主天然等价。
