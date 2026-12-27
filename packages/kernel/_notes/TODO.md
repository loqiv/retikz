# Kernel TODO

- TODO-具名图层视口合成: Vanilla 已按名称隔离各层的编译会话；剩余问题是同一视口的合成、命中和未变层的局部重绘，同时一并评估全仓零消费的 `LayerStack` / `compileLayers` 的去留、所有权与迁出边界，见 [声明式输入与简写](./decisions/settled/authoring-adapters.md)。
- TODO-VanillaDom增量更新契约: `vanilla/dom` 的 `SceneView` 宿主挂载入口当前接受 `reconciler.mode: 'incremental'`，但 `SceneView` 仅暴露 `replace()`，缺少 `update(batch)` 与 `getScopeId()` 增量更新闭环；待后续统筹 DOM 增量接入方案时决定补齐增量更新 API 还是收窄 `MountOptions`。
- TODO-有效属性变化影响: 由 Core 区分可复用布局结果与绘制计算，Reconciler 按依赖传播变化，不要求 Scene 按 layout / paint 分组，见 [Reconciler 与增量编织](./decisions/settled/reconciler-weave.md)。
- TODO-交互命中与语义定位: 为 React、Vanilla 与两个渲染后端设计无公开 id 的定位和事件分发，以 scope、子索引和快照版本区分同名或过期目标；同一声明的多个图元映射回同一节点，不暴露可变 WeaveNode。原规划排除 v0.5、v0.6。
- TODO-无界面交互契约: 按真实宿主场景评估命中结果、选择状态、事件载荷与来源信息；不引入编辑器 UI。
- TODO-跨框架运行时适配: 仅在 React / Vanilla 接口稳定且有维护者时评估 Vue 或 Svelte 宿主。
- TODO-渐进计算与调度: 结合真实大场景评估并发调度、时间切片、渐进物化和生成会话；与同步增量计算区分（早期 v0.5 候选草案 040/041/042 已随独立 Runtime 移除一并作废，待真实大场景重新立项）。
- TODO-三维投影归属评估: 与 Viz 核对二维投影是否应由 Plot 或独立坐标域负责，仅评估点投影与按深度派生样式；不让 Core IR 或后端解释三维相机。
- TODO-跨后端图元重评: 位图、mesh、SDF 或效果图出现跨后端共同需求时，再评估 Scene 契约的可序列化表示和降级行为。
- TODO-路径求交与装饰: 据至少两个独立领域场景评估 Math 求交原语、motif 与现有沿线标记能力的缺口和归属；先验证扩展或语法糖，不为单个成品增加 Core 契约。
- TODO-动画系统重设计: 下个版本重新设计动画模型、轨道预设契约与跨后端播放机制，一并重设计 SVG 交互动画 `data-retikz-anim` 的存储载体与载荷体积（避免将完整关键帧与时序 JSON 直接内联在 DOM 属性上），并将 SVG `onEvent` 动画触发器与统一事件路由收口（不再与 `HydrationController` 分裂为两套监听机制）；同时明确事件契约边界——Retikz 仅承诺内置 `RetikzEvent` 的跨后端一致行为，允许透传原生 DOM 事件名但相关兼容与冒泡风险由调用方自负。
- TODO-Canvas组透明度离屏合成: 评估在 Canvas 后端为带 `opacity` 的组及多绘制操作（fill + stroke + arrow）引入离屏缓冲合成，以消除直接叠加 `globalAlpha` 导致的重叠区双重穿透并与 SVG 整体合成对齐，需结合 bbox 裁剪与性能预算单独开轻量 ADR。
- TODO-自定义Scope包络: 评估是否将 ScopeBoundingShape 从闭合枚举扩展为支持自定义包络计算契约
- TODO-模板字面量类型与Schema收窄: 下版本协作 Viz（Table / Plot）与 Schematic（Diagram）评估用 TS 模板字面量类型与 Zod `templateLiteral` 收窄结构化字符串契约，包括 Table / Plot 主题默认层来源路径（按 `kind` 判别绑定 `path` 格式并精简 `superRefine`）、`PlotLocator['resolve']` 地址类型，以及 Table 边框图内部键与 Flow 布局能力证据名；避开 Zod v4 `templateLiteral` 忽略 `number().positive()` 与拼接非锚定正则（如 `NonBlankStringSchema`）的限制，保持 `RelativeFontSizeSchema` 与开放语法校验不变。
- TODO-主题语义色与跨包字体样式合并统一: 下版本协作 Library（Standard）、Diagram（Link / Lane）与 Viz（Plot / Chart / Table）统一设计主题与样式文本契约，明确 Core 原子 IR 是否及如何消费 `CanonicalTheme` 语义色 / 分类色与明暗底色，并统一全仓字体与文本样式覆盖合并语义（消除同包及跨包逐字段合并与整对象替换分裂）。
- TODO-Canvas单图元脏矩形绘制: 评估将 Canvas 运行时增量重绘从当前顶层图元（display-list）保守脏区细化为单个图元（含嵌套子树）的脏矩形绘制，并明确图元级局部缓存与事务回滚边界。
- TODO-Label支持完整Node形态: 评估让 Node / Path 的 label 支持完整的 Node 视觉与布局能力（形状、填充、描边、内边距、阴影、文本排版等），但在命名空间与连接关系上保持附属语义——不对外发布名称与锚点，不允许被其他元素或路径引用关联。
- TODO-Foundation支持oklch颜色解析: 评估将 `@retikz/render` 动画层中的 `oklch(...)` 解析与 sRGB 转换下沉到 `@retikz/foundation` 的 `parseStaticCssColor`，使 `compositeOpaqueColor`、颜色数值混合与渲染层共用单一 CSS Color 4 解析实现。
