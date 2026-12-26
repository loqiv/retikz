---
description: 为 @retikz/render/svg 引入 SvgOutputMode 区分水合与静态导出，分层省略 SVG 默认属性与冗余结构，并在静态模式移除水合挂点、补齐 xmlns、拍平分组、提升主字体与复用路径。
keywords: SvgOutputMode、SvgDocumentOptions、RenderToStringOptions、RenderToSvgOptions、buildSvgDocument、renderToSvgString、reusePaths、SVG 静态导出、默认属性省略、空分组拍平、主字体提升、路径复用
---

# ADR-003：SVG 输出模式（`SvgOutputMode`）与输出体积精简

- 状态：Accepted
- 决策日期：2026-12-26
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[Core 绘图完备设计](../../architecture/core-drawing-complete.md)、[场景表示、绘制顺序与后端边界](../settled/scene-rendering.md)

## 背景与目标

`@retikz/render/svg` 同时服务两类消费场景：需要与客户端保留式 DOM 对账、水合及宿主 CSS 隔离 1:1 对齐的 SSR 渲染，以及 `@retikz/cli` 等离线独立 `.svg` 文件导出。当前实现存在两类问题：

1. **全场景冗余结构与输出缺陷**：构建 SVG 节点时持续输出无继承风险的非继承默认值（如 `opacity="1"`、`rx="0" ry="0"`、等圆角重复 `ry`）以及 `stroke="none"` 或未设置描边附带的整套 `stroke-*`；单行文本强制嵌套冗余 `<tspan>`，多行 `<tspan>` 重复输出与父 `<text>` 同值的继承属性；箭头变换未按精度规则舍入且输出 `rotate(0)` 等恒等变换。
2. **水合与静态导出契约边界过窄**：既有 `RenderToStringOptions.reusePaths` 仅覆盖匿名纯填充路径 `<use>` 复用，未能统一表达“无需客户端水合、无外部宿主 CSS 与运行时交互的独立静态 SVG 导出”意图；静态导出仍携带全量 `data-retikz-id` 与无法在离线文件执行的交互动画描述符、逐元素输出 SVG 规范继承默认值与透明描边、保留空 `<g>` 分组与可合并的连续纯变换嵌套 `<g>`、在每个文本节点重复输出长 `font-family` 回退链、静态路径复用白名单遗漏描边属性，且需由下游 CLI 手工补入 `xmlns` 命名空间。

本决策旨在：

- 在不破坏 `Scene` 后端中立契约、宿主 CSS 继承隔离、指针命中语义与浏览器保留式 DOM 1:1 拓扑的前提下，消除全场景 SVG 冗余结构与箭头/变换输出缺陷；
- 以统一的 `SvgOutputMode` 区分 `hydratable`（默认）与 `static` 两种输出模式，使 `static` 模式直接产出确定性、独立可序列化（不依赖 Retikz 客户端运行时）的静态 SVG（补齐 `xmlns`、省略继承默认值与无视觉描边、剥离水合与运行时交互挂点、拍平空 `<g>` 并合并单子纯变换 `<g>`、等价提升主 `font-family` 并扩展路径 `<use>` 复用；外部 `http(s)` 图片 `href` 等远端资源由调用方决定是否内联，SVG 序列化层不发起网络拉取）。

## 决策：以 `SvgOutputMode` 统一区分水合与静态模式，分层执行零拓扑变更精简与独立静态导出优化

在 `@retikz/render/svg` 中新增 `SvgOutputMode` 常量对象枚举（`Hydratable: 'hydratable'`、`Static: 'static'`）并作为其唯一公开定义与导出入口，作为 `SvgDocumentOptions.mode`（默认 `'hydratable'`）供 `buildSvgDocument` 与 `renderToSvgString` 共享，并直接移除过窄的 `RenderToStringOptions.reusePaths`。两层优化职责划分如下：

1. **全模式共享精简（保持 1:1 节点拓扑、宿主样式隔离与指针命中等价，适用于 `hydratable` 与 `static`）**：
   - 省略无继承风险的 SVG 非继承默认值（`opacity="1"`、`<rect>` 的 `rx="0" ry="0"`，以及 `rx === ry` 且非零时省略 `ry`）；
   - 当图元显式设置 `stroke === 'none'` 且不存在描边类动画/截帧轨道时，全模式整组省略全部 `stroke-*` 附属属性；`hydratable` 模式下保留显式 `stroke="none"`、未设 `stroke` 时的显式 `stroke-*` 属性与透明描边（分别守恒宿主描边继承隔离、宿主描边继承属性等价与指针命中），`static` 模式对未设 `stroke` 与 `stroke === 'none'` 均整组省略 `stroke` 及全部 `stroke-*`；
   - 在合并后有效样式与动态覆盖优先级严格等价的前提下，单行 `<text>` 将唯一行样式合并至 `<text>` 并直接输出文本节点；多行 `<tspan>` 仅省略与父 `<text>` 有效继承值一致的属性及首行零偏移 `dy`；
   - 坐标与角度变换按默认坐标精度舍入，无量纲缩放倍率采用防退化精度（非零倍率不得舍入为零），所有变换序列跳过恒等项并将等比 `scale(s s)` 简写为 `scale(s)`。
2. **静态模式独占优化（`mode: SvgOutputMode.Static`，面向无外部宿主 CSS、无客户端水合与无 JS 运行时的离线独立 SVG）**：
   - `renderToSvgString` 在根 `<svg>` 上输出 `xmlns="http://www.w3.org/2000/svg"`，使返回字符串本身即为完整独立 SVG XML 文件；
   - 省略等于 SVG 2 规范初始值的继承呈现属性（如 `fill-opacity="1"`、`stroke-opacity="1"`、`stroke-width="1"`、`stroke-linecap="butt"`、`stroke-linejoin="miter"`、`fill-rule="nonzero"`、`clip-rule="nonzero"`、`text-anchor="start"`、`dominant-baseline="alphabetic"`、`font-weight="400"/'normal'`、`font-style="normal"`），动画目标属性按需保留；
   - 对无描边类动画/截帧轨道且描边视觉不可见（透明色、`strokeOpacity === 0` 或 `strokeWidth <= 0`）的图元，整组省略 `stroke` 及所有 `stroke-*` 属性；
   - 省略 `data-retikz-id` 与需要运行时 WAAPI 绑定的交互/手动动画数据属性（`data-retikz-anim`、`data-retikz-animation-owner`），原生 CSS 自动播放与静态截帧保持完整，交互/手动轨道降级为静态原貌并经既有告警回调提示；
   - 按不动点递归拍平既无属性又无内联 `style` 的空 `<g>` 分组，并将父子均仅含 `transform` 且无 `style` 的单子连续 `<g>` 合并为 `<g transform="T1 T2">`；
   - 仅在保持全图每个文本节点有效继承字体严格一致的前提下，利用显式 `defaultFontFamily` 或自动提升的最高频 `font-family`（出现 ≥ 2 次，平票按首次出现顺序确定性决胜）消除重复 `font-family` 声明；
   - 在描述树层执行确定性的 `<defs>` / `<use>` 路径去重，放宽可共享路径属性白名单以覆盖带描边属性的重复路径与箭头轮廓，保证 `buildSvgDocument` 与 `renderToSvgString` 在相同输入下产出一致的描述树与资源引用。

理由：

1. **同时守恒保留式拓扑、宿主样式隔离与指针命中语义**：`hydratable` 嵌入宿主 HTML/React DOM（根 `<svg>` 可接收外部 `className`/`style` 与页面字体继承），且浏览器端保留式渲染器依赖 `GroupPrimitive <-> <g>` 1:1 映射、`data-retikz-id`、透明描边 `visiblePainted` 命中以及客户端与 SSR `adopt` 属性完全一致。将继承默认值省略、透明描边裁剪、根字体去重、分组拍平与去水合挂点收口到 `static` 模式，既避免 `hydratable` 出现任何宿主样式污染、命中丢失或水合失配，又在独立静态导出中释放全部压缩收益。
2. **面向意图收敛单一模式开关并收口独立文件职责**：独立静态 SVG 导出天然对应无水合、无外部宿主 CSS、无 JS 运行时交互且需带 `xmlns` 的统一场景边界。对齐 `@retikz/reconciler` 的 `ReconcilerMode` 范式，用单一 `SvgOutputMode` 取代过窄的 `reusePaths`，并把 `xmlns` 责任收归 `@retikz/render/svg`，消除下游 CLI 的正则补丁与碎布尔开关。
3. **保持 `Scene` 后端中立与单一事实源**：Canvas 2D 不存在 DOM 属性继承，`Scene` 图元必须保持自包含；将 SVG 规范默认值省略、字体继承提升与路径 `<use>` 复用留在 `@retikz/render/svg`，覆盖所有上游来源的文本与几何，同时不把 SVG 继承模型倒灌给 `@retikz/core` 与 Canvas。

## 基础数据结构与公开契约

### 1. `@retikz/render/svg` 输出模式、结构属性与选项契约

变更前：

- `@retikz/render/svg` 未导出 `SvgOutputMode`；
- `SvgStructuralAttrs` 不含 `xmlns`；
- `SvgDocumentOptions` 包含 `idPrefix`、`defaultFontFamily`、`animate`、`onWarn`、`snapshotAt`、`trace`，不含输出模式选项；
- `RenderToStringOptions` 继承 `SvgDocumentOptions`，并包含 `reusePaths?: boolean`（默认 `false`）、`width?: number`、`height?: number`。

变更后：

- 在 `@retikz/render/svg` 根入口定义并导出公开常量对象枚举及同名类型 `SvgOutputMode`（为全仓唯一公开定义入口）；
- `SvgStructuralAttrs` 新增可选 `xmlns?: string`；
- `SvgDocumentOptions` 新增可选 `mode?: SvgOutputMode`（默认 `SvgOutputMode.Hydratable`）；
- `RenderToStringOptions` 移除 `reusePaths`，继承 `SvgDocumentOptions`（含 `mode`）并保留 `width?: number`、`height?: number`。

```ts
/** SVG 描述树与字符串的输出模式 */
export const SvgOutputMode = {
  /** 保留与客户端渲染器 1:1 对齐的 DOM 拓扑、水合挂点、交互能力与宿主样式隔离，适用于 SSR 水合与增量对账 */
  Hydratable: 'hydratable',
  /** 面向离线独立 SVG 文件输出，补齐 xmlns、省略继承默认值与无视觉描边、移除水合与运行时交互挂点、拍平分组、等价提升主字体并复用重复路径 */
  Static: 'static',
} as const;

export type SvgOutputMode = ValueOf<typeof SvgOutputMode>;

export type SvgStructuralAttrs = {
  // ...既有字段保持不变
  /** 独立 SVG 文档根元素的 XML 命名空间声明（静态字符串导出时写入） */
  xmlns?: string;
};

export type SvgDocumentOptions = {
  // ...既有字段（idPrefix、defaultFontFamily、animate、onWarn、snapshotAt、trace）保持不变
  /**
   * SVG 输出模式；需要客户端水合或保留式增量对账时使用默认 `'hydratable'`，导出离线独立文件时使用 `'static'`
   * @default SvgOutputMode.Hydratable
   */
  mode?: SvgOutputMode;
};

export type RenderToStringOptions = SvgDocumentOptions & {
  // 移除 reusePaths?: boolean
  width?: number;
  height?: number;
};
```

字段约束：

- `mode`：可选，取值 `'hydratable' | 'static'`，缺省为 `SvgOutputMode.Hydratable`（`'hydratable'`）。
- `xmlns`：可选字符串；仅在 `renderToSvgString` 且 `mode === SvgOutputMode.Static` 时于根 `<svg>` 自动写入 `'http://www.w3.org/2000/svg'`，`buildSvgDocument` 与 `hydratable` 模式不自动写入。

### 2. `@retikz/vanilla` SVG 序列化透传契约

变更前：`RenderToSvgOptions.output` 包含 `idPrefix?: string`、`width?: number`、`height?: number`。

变更后：`RenderToSvgOptions.output` 新增可选 `mode?: SvgOutputMode`（接受来自 `@retikz/render/svg` 的 `SvgOutputMode` 及对应字符串字面量，缺省沿用 `'hydratable'`），由 `renderToSvg` 直接透传至 `renderToSvgString`；当 `output.mode === SvgOutputMode.Static` 且未显式传入 `animation.enabled` 时，默认启用自动播放动画（`animate: true`），不再依赖宿主 `prefers-reduced-motion` 媒体偏好以保证跨环境确定性（显式 `animation.enabled: false` 与 `animation.snapshotAt` 仍按既有优先级生效）；`@retikz/vanilla` 不重复定义或重导出 `SvgOutputMode` 枚举（对齐 `ReconcilerMode` 范式）：

```ts
export type RenderToSvgOptions = {
  output?: {
    idPrefix?: string;
    width?: number;
    height?: number;
    /** SVG 输出模式，缺省为 `'hydratable'`；导出离线独立静态文件时可传 `'static'` */
    mode?: SvgOutputMode;
  };
  animation?: {
    enabled?: boolean;
    snapshotAt?: number;
  };
};
```

### 3. `@retikz/cli` 静态导出调用契约

变更前：`@retikz/cli` 内部调用 `renderToSvgString` 时传入 `reusePaths: true`，并对返回字符串手工正则补入 `xmlns="http://www.w3.org/2000/svg"`。

变更后：`@retikz/cli` 改传 `mode: SvgOutputMode.Static`，直接使用 `renderToSvgString` 返回的完整独立 SVG 字符串（不再手工补入 `xmlns`）；CLI 命令行参数、诊断码与输出回执格式不变。

## 行为、失败语义与兼容性

### 全模式共享行为（`hydratable` 与 `static`）

- **非继承默认值省略**：
  - 省略 `opacity === 1`（除非图元存在活跃/截帧 `opacity` 动画轨道需要显式基准）；
  - `<rect>` 省略 `cornerRadius === 0` 对应的 `rx`/`ry`；当 `rx === ry` 且非零时仅输出 `rx`、省略 `ry`。
- **无描边裁剪（守恒宿主隔离、继承等价与指针命中）**：
  - 当几何图元显式设置 `stroke === 'none'` 且不存在描边类动画/截帧轨道（`stroke`、`strokeWidth`、`strokeOpacity`、`pathDraw`、`dashOffset`）时，全模式整组省略全部 `stroke-*` 附属属性；
  - `hydratable` 模式下保留显式 `stroke="none"`（防止宿主 `<svg>` 外部 CSS 描边继承穿透）、未设 `stroke` 时显式声明的 `stroke-*` 属性（确保继承宿主描边时宽度、透明度、虚线与命中区域不变）以及透明描边（如 `'transparent'`、`#00000000`）与 `strokeWidth`（保证 SVG `visiblePainted` 指针命中语义与 Canvas 一致）；`static` 模式下对 `stroke` 未定义与 `stroke === 'none'` 均整组省略 `stroke` 及全部 `stroke-*`。
- **文本结构精简（守恒行级覆盖、相对样式计算、CSS 变量回退与动画优先级）**：
  - 单行文本（`lines.length === 1`）沿用图元自身 `y`；仅当合并后有效样式与覆盖优先级严格等价时，才将行级 `fill`、`opacity`（作为 `fill-opacity`）、`fontSize`、`fontFamily`、`fontWeight`、`fontStyle` 合并至 `<text>` 并直接输出文本字符串、去掉 `<tspan>`。以下情形必须保留 `<tspan>`：① 块级存在活跃或截帧 `fill` 轨道且行级显式设置了 `line.fill`；② 行级存在依赖父级上下文计算的相对样式值（如 `line.fontWeight` 为 `'bolder'` / `'lighter'`）或 CSS 全局关键字（含 `fill`、`fontFamily`、`fontWeight`、`fontStyle` 上的 `inherit`/`initial`/`unset`/`revert`/`revert-layer`）；③ 行级 `fill`/`fontFamily`/`fontWeight`/`fontStyle` 含动态 CSS 变量 `var(...)` 且块级存在与之不同的显式声明（防止变量未定义时丢失块级回退值）；既有不支持的文本动画属性（如文本 `fillOpacity`）继续按原降级规则告警跳过，不借本次精简扩展动画支持范围；
  - 多行文本（`lines.length > 1`）保留 `<tspan>`；所有可继承属性（`font-family`、`font-size`、`font-weight`、`font-style` 等）仅在与父 `<text>` 有效继承值完全一致且非相对叠算值（如 `bolder`/`lighter`）与 CSS 全局关键字时省略，不得仅因等于 SVG 规范初始值而删除显式恢复默认值的行级覆盖（如父级 `fontWeight: 700`、子行显式 `fontWeight: 400` 必须保留）；仅当块级无活跃/截帧 `fill` 轨道且 `line.fill === primitive.fill` 且非 CSS 全局关键字时省略行级 `fill`；首行 `dy === 0` 时省略 `dy`。
- **变换与箭头精度**：
  - 坐标与角度变换（`translate`、`rotate`）统一按默认坐标精度舍入；
  - 无量纲缩放倍率（`scale`）采用更高防退化精度（非零缩放倍率不得因舍入退化为 `0`，有效缩放不得误判为恒等）；
  - 跳过舍入后严格恒等的变换项（`translate(0 0)`、`rotate(0)`、`scale(1 1)`），等比缩放简写为 `scale(s)`；所有变换均被省略时移除 `transform` 属性。
- **水合模式字体一致性**：
  - `hydratable` 模式下 `defaultFontFamily` 仅写入根 `<svg>`，不删除 `<text>` / `<tspan>` 自身 `font-family`，保证 SSR 序列化与客户端保留式渲染器在 `adopt` 阶段节点属性严格对齐。

### 静态模式独占行为（`mode: SvgOutputMode.Static`）

- **独立文件命名空间**：`renderToSvgString` 在根 `<svg>` 写入 `xmlns="http://www.w3.org/2000/svg"`。
- **继承默认值省略（以有效继承值不变为前提）**：在无外部宿主 CSS 的独立文档前提下，对文档内祖先未设置对应非默认继承值的元素（即删除后有效继承值仍等于该初始值），省略等于 SVG 2 规范初始值的继承属性：`fill-opacity="1"`、`stroke-opacity="1"`、`stroke-width="1"`、`stroke-linecap="butt"`、`stroke-linejoin="miter"`、`fill-rule="nonzero"`、`clip-rule="nonzero"`（含 `<clipPath>` 内路径）、`text-anchor="start"`、`dominant-baseline="alphabetic"`、`font-weight="400" | 'normal'`、`font-style="normal"`（若图元对某属性存在活跃实时动画轨道则保留该属性基准；`<tspan>` 等受父级显式非默认值影响的子节点严格按父级有效继承值比对，不得删除显式恢复初始值的覆盖）。
- **无视觉描边裁剪**：在无描边类动画/截帧轨道的前提下，满足以下任一条件即整组省略 `stroke` 及全部 `stroke-*` 属性（优先级高于描边值形态）：① `stroke` 未定义或为 `'none'`；② `strokeOpacity === 0` 或 `strokeWidth <= 0`（对任意描边值含 `url(...)`/`var(...)` 均视觉不可见，且不再登记无用描边资源）；③ `stroke` 为全透明字面量颜色（`'transparent'`、alpha 为 0 的十六进制或函数色；`url(...)`/`var(...)`/`context-stroke` 在 `strokeOpacity > 0` 且 `strokeWidth > 0` 时视为潜在可见、不得误判为透明）。
- **水合挂点与动画语义边界**：
  - 不输出 `data-retikz-id`、`data-retikz-anim` 与 `data-retikz-animation-owner`；
  - 原生 CSS 自动播放动画（`animate !== false` 且未设 `snapshotAt`）与静态截帧（`snapshotAt !== undefined`）完整生效；`animate === false` 渲染静态原貌；
  - 需要运行时 WAAPI 绑定的交互或手动触发轨道在 `static` 实时动画模式下不输出运行时数据属性或交互包裹组，渲染静态原貌并通过既有 `onWarn` 通道发出降级告警，且被跳过的交互/手动轨道不干扰同图元上自动播放轨道的冲突判定与渲染；在 `snapshotAt` 静态截帧模式下，与 `hydratable` 一致，交互/手动轨道按截帧契约直接保持静态原貌而不额外产生交互告警。
- **分组结构不动点优化**：
  - 既无任何属性又无内联 `style` 的空 `<g>` 分组被拍平（其子节点按原顺序提升至父级，零子节点空组直接移除）；含非空 `style`（如静态截帧变换）的 `<g>` 必须保留；
  - 仅含 `transform` 属性且无 `style` 的 `<g>`，若唯一子节点同样为仅含 `transform` 属性且无 `style` 的 `<g>`，合并为单一 `<g transform="T1 T2">`；
  - 上述两条规则迭代收敛至不动点（空组拍平后新暴露的单子纯变换链同样继续合并），并同时覆盖正文与 `<defs>` 图案 motif 子树。
- **等价主字体提升与省略**：
  - 仅当删除声明后节点的实际继承字体保持严格一致时省略 `font-family`（例如根为 `A`、`<text>` 为 `B`、`<tspan>` 为 `A` 时，`<tspan>` 必须保留 `font-family="A"`）；
  - 显式传入 `defaultFontFamily` 时，根 `<svg>` 使用该值，省略有效字体与之相同的 `<text>` 声明；
  - 未显式传入 `defaultFontFamily` 时，仅当全图所有文本（含资源内文本）均显式指定独立静态有效字体（不存在未指定字体、依赖祖先上下文的 `inherit`/`initial`/`unset`/`revert`/`revert-layer` 或无法证明独立有效的动态 `var(...)` 字体声明）且最高频 `<text>` 字体出现 ≥ 2 次（平票按首次出现顺序确定性决胜）时，将其提升至根 `<svg font-family="...">` 并删除匹配 `<text>` 节点（含经动画装饰后的最终节点）的 `font-family`；否则放弃自动提升。
- **确定性路径 `<defs>` / `<use>` 复用**：
  - 在 `buildSvgDocument` 产出描述树阶段对正文中的 `<path>` 执行复用：要求具有 `d`、无子节点、无 `id`/`class`/`transform`/`clip-path`/`filter`/`pointer-events`/`data-*`、无非白名单动画派生属性（如 `pathLength`、`data-retikz-anim` 或动画 `class`；仅烘焙为普通静态呈现属性的截帧路径与静态路径按同一安全呈现白名单处理）、无未解析 `context-stroke`，全部属性属于安全呈现白名单（`d`、`fill`、`fill-opacity`、`fill-rule`、`stroke`、`stroke-width`、`stroke-opacity`、`stroke-linecap`、`stroke-linejoin`、`stroke-dasharray`、`stroke-dashoffset`、`opacity`）且内联 `style` 仅限 `fill`/`stroke`；
  - 每个 `<use>` 实例保留自身全部绘制属性、资源引用（`url(#...)`）与内联颜色变量，仅将共享几何 `d` 抽取至 `<defs>` 中的纯几何 `<path id="..." d="..." />`，且仅在净字节数严格缩小时提取；相同输入与 `idPrefix` 下资源定义顺序与引用完全确定性。

### 失败与诊断

- 无新增错误码；`mode` 由 TypeScript 联合类型静态约束，未传时默认 `SvgOutputMode.Hydratable`。
- `static` 模式下遇到无法在离线 SVG 自动执行的交互/手动动画轨道时，经既有 `onWarn`（`{ backend: 'svg', feature: 'animation', message }`）通道告警并渲染静态原貌；其余拓扑校验与动画降级语义不变。

### 兼容性 / Breaking 与宿主等价性

- **公开 API 破坏性变更（0.x 直接替换）**：移除 `RenderToStringOptions.reusePaths`，不保留兼容字段或别名；原传入 `reusePaths: true` 的调用方改传 `mode: SvgOutputMode.Static`。
- **SVG 输出变更**：`hydratable` 模式下不再输出无继承风险的非继承默认值、无描边时的 `stroke-*` 附属属性、恒等变换以及无覆盖/相对计算冲突的单行 `<tspan>`；所有变更对浏览器渲染、宿主样式隔离、指针命中及客户端保留式 `adopt` / `entityPatch` 语义等价。`static` 模式产出离线独立 SVG，不保留 `data-retikz-id`、1:1 空 `<g>` 拓扑与运行时交互绑定。
- **React / Vanilla 等价性**：
  - `@retikz/vanilla` 的 `renderToSvg` 通过 `output.mode` 对等暴露 `SvgOutputMode`，在 `static` 模式下默认动画策略同样脱离宿主 `prefers-reduced-motion` 偏好，与 `@retikz/render/svg` 语义完全一致；
  - `@retikz/react` 客户端 `<Layout renderer="svg">` 与 `@retikz/vanilla` DOM 挂载始终运行在保留式渲染与水合会话中，固定采用 `hydratable` 拓扑，不开放 `mode: 'static'`；服务端离线静态导出通过 `@retikz/vanilla` `renderToSvg` 或 `@retikz/render/svg` `renderToSvgString` 执行。

## 实现摘要与遗留风险

- **实现摘要**：已按本决策在 `@retikz/render/svg`、`@retikz/vanilla`、`@retikz/cli` 及文档站与待发布 changelog 完成闭环落地：`@retikz/render/svg` 唯一导出 `SvgOutputMode` 并在 `hydratable` / `static` 两层分别落实零拓扑精简与离线静态优化，`@retikz/vanilla` 透传 `output.mode` 并使静态缺省动画脱离宿主媒体偏好，`@retikz/cli` 默认切换至 `SvgOutputMode.Static` 并移除手工 `xmlns` 补丁。
- **遗留风险与后续事项**：
  - 本次验证聚焦功能等价、宿主隔离与契约一致性，未执行运行时性能基准与真实 LLM 三组 AB 复测；
  - 静态导出不主动联网内联外部 `http(s)` 图片 `href`，需离线完全自包含的调用方须自行传入已内联资源；
  - 已沉淀架构文档中对旧 `reusePaths` 选项的历史引用留待 Kernel v0.6 发布准备阶段统一归档更新。

## 实施摘要与遗留风险

- **实施摘要**：已完成 `@retikz/render/svg` 唯一公开枚举 `SvgOutputMode` 与 `SvgStructuralAttrs.xmlns` 落地并移除 `RenderToStringOptions.reusePaths`；全模式零拓扑精简与静态模式独立文件优化（`xmlns` 写入、安全继承默认值与无视觉描边裁剪、水合与交互挂点剥离、正文及图案分组不动点优化、安全主字体提升与描述树层路径 `<use>` 复用）均已按契约交付；`@retikz/vanilla` 透传 `output.mode` 并在静态缺省动画下保持跨环境确定性，`@retikz/cli` 默认切换至 `static` 模式并同步完成双语文档与 Kernel v0.6 待发布变更记录。
- **遗留风险**：① 本次实施未运行性能基准与端到端 LLM 实测对照，相关收益与开销仅由静态性能审查与离线样例字节观测支撑；② 既有历史归档文档中对旧开关的引用留待 v0.6 发布准备阶段统一清理；③ `static` 模式不发起网络拉取，远端 `http(s)` 图片资源的离线自包含性仍由调用方负责。
