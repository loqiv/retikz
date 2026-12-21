import { translateLayoutApiReference } from './layout.en';

/** 布局组件公开说明的受审阅英文翻译 */
const translations: Readonly<Record<string, string>> = {
  '使用与 Flex 组件相同的求解器按需分配一组直接子项':
    'Solves a group of direct children on demand with the Flex solver.',
  '使用与 Grid 组件相同的求解器按需分配一组直接子项':
    'Solves a group of direct children on demand with the Grid solver.',
  未投影的贡献或带调用方选择的逐项分配: 'Unprojected contribution or per-item allocation with caller-owned selections',
  '共享 Flex 或 Grid 分配算法的数值分组计算函数签名':
    'Numeric group calculator using the Flex or Grid allocation algorithm',
  '数值分组求解上下文；分组键仅在当前实例内有效，显式输入须覆盖回调读取的非追踪数据':
    'Numeric group context. Keys are local to one instance. Include all untracked callback dependencies in the inputs.',
  按稳定键与显式参数获取或计算可跨请求复用的领域事实:
    'Gets or computes a reusable layout fact by stable key and explicit inputs',
  实例内稳定且非空的逻辑分组标识键: 'Stable, nonempty group key within this instance',
  覆盖回调闭包所读非追踪数据的显式依赖列表: 'Explicit dependencies for untracked values read by callbacks',
  数值分组的完整布局结果及按来源序排列的各项最终选择: 'Full group layout and final item selections in source order',
  '调用方在各项 `layout` 回调中返回的选择结果类型': 'Selection returned by each item’s `layout` callback',
  '容器对外发布的对齐参考线，省略表示无对齐线': 'Alignment guides exposed by the container. Omit when there are none.',
  容器自身的局部占位边界: 'Local allocation bounds of the container',
  扣除内边距后的内容区域边界: 'Content bounds after subtracting padding',
  按来源顺序排列的各项放置几何及其最终选择: 'Item placements and final selections in source order',
  '数值求解的直接子项配置，最终选择由调用方拥有':
    'Direct child input for the numeric solver. The caller owns the final selection.',
  '底层 Flex 或 Grid 项配置类型': 'Underlying Flex or Grid item options',
  '调用方在 `layout` 中附带的私有选择结果类型': 'Caller-owned selection returned by `layout`',
  '槽位、实际外框和放置均使用父容器局部坐标，按来源顺序提供':
    'Slots, actual bounds and placements in parent-local coordinates, in source order',
  平移至容器局部空间后的子项实际占位边界: 'Actual allocation bounds translated into container-local coordinates',
  子项在容器内的稳定标识键: 'Stable item key within the container',
  子项在容器局部空间中的分配槽位矩形: 'Allocated slot rectangle in container-local coordinates',
  子项在原始声明列表中的零基索引: 'Zero-based item index in source order',
  从子项局部原点到容器局部坐标的平移量: 'Translation from the item origin to container-local coordinates',
  '只承载布局几何，不携带选择、绘制或发布权的领域投影键':
    'Projection key for layout geometry only. It grants no selection, drawing or publication rights.',
  '声明一维弹性布局容器的 React 组件，按主轴方向排列子项并支持换行、伸缩与对齐':
    'React component that arranges flex items along a main axis with wrapping, growth, shrinking and alignment',
  '`FlexLayout` 的组件属性，继承 `FlexLayoutOptions` 的容器尺寸、主轴方向、换行、间距、对齐与辅助参考线配置':
    'Props for `FlexLayout`, inheriting container size, main-axis direction, wrapping, gaps, alignment and guides from `FlexLayoutOptions`',
  '可直接放入 `@retikz/react` 的 `<Layout>` 或其他布局子项中；直属子元素须使用 `FlexLayoutItem` 包裹':
    'Place it inside `<Layout>` from `@retikz/react` or inside another layout item. Wrap each direct child in `FlexLayoutItem`',
  '可选的自定义来源元数据，由 React 收集器透传并在场景归一化时原样保留，不进入持久化 IR':
    'Optional source metadata passed through by the React collector and preserved during scene normalization. It is not part of the persistent IR',
  '弹性布局的直属子元素，每项必须为 `FlexLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）':
    'Direct children must be `FlexLayoutItem` elements. Arrays and `Fragment` are supported; nullish values and booleans are ignored',
  '声明弹性布局的单个直属子项，必须作为 `FlexLayout` 的直接子元素使用':
    'Declares one flex item as a direct child of `FlexLayout`',
  '`FlexLayoutItem` 的组件属性，包含弹性子项的基础尺寸、伸缩系数、尺寸上下限、外边距与交叉轴对齐配置，以及内容来源':
    'Props for `FlexLayoutItem`, including basis, growth and shrink factors, size limits, margins, cross-axis alignment and content source',
  '通过 `children` 传入恰好一个可绘制 JSX 元素，或通过 `ir` 直接传入已构建的 Core IR 节点，\n并在属性上配置该子项的伸缩比例、尺寸范围与对齐方式':
    'Pass exactly one drawable JSX element via `children` or a prebuilt Core IR node via `ir`. Set flex factors, size limits and alignment on the item',
  '当前元素在同级列表中的稳定声明身份，映射到 IR 的 `key` 字段；不会读取 React 保留的 `key` 属性':
    'Stable sibling identity mapped to the IR `key` field; does not read React’s reserved `key` prop',
  '当前子项在弹性布局容器内的稳定标识，对应 IR 的 `key` 字段；省略时由布局引擎按位置自动生成，不会读取 React 保留的 `key` 属性':
    'Stable identifier within the flex container, mapped to the IR `key`. If omitted, the layout engine generates a positional key without reading React’s reserved `key` prop',
  '被直接渲染在 `FlexLayout` 之外时抛出': 'Thrown when rendered directly outside `FlexLayout`',
  '放入当前布局槽位的单个可绘制 JSX 子元素（如 `<Node>`、`<Scope>` 或嵌套布局），与 `ir` 互斥':
    'A single drawable JSX child in this slot, such as `<Node>`, `<Scope>` or a nested layout. Mutually exclusive with `ir`',
  '直接传入已构建的 Core IR 子图形节点，与 `children` 互斥':
    'A prebuilt Core IR node for this item. Mutually exclusive with `children`',
  '创建弹性布局容器的 Vanilla 嵌入输入': 'Creates a Vanilla embed for a flex container',
  '传给 `flexLayout` 的弹性布局容器配置，继承 `@retikz/layout` 的容器箱体、主轴方向、换行、间距与对齐选项，并支持辅助参考线与 Vanilla 子项输入':
    'Options for `flexLayout`. Inherits box sizing, main-axis direction, wrapping, gaps and alignment from `@retikz/layout` and accepts guides and Vanilla items',
  按声明顺序排列的弹性布局直属子项列表: 'Direct flex items in declaration order',
  "布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局）":
    "Layout guides. Pass a drawing function or an options object; `scope` defaults to `'self'` (this container only), and `'subtree'` also covers descendant layouts",
  '容器箱体、主轴方向、换行、间距、对齐、辅助参考线及直属子项配置':
    'Container box, main-axis direction, wrapping, gaps, alignment, guides and direct items',
  '可选的自定义来源元数据，会在场景归一化时原样保留供上层消费，不进入持久化 IR':
    'Optional source metadata preserved during scene normalization for downstream consumers and excluded from persistent IR',
  '可直接加入场景或父级布局的 `InputEmbed` 对象': 'An `InputEmbed` that can be added to a scene or parent layout',
  '传给 `flexLayout` 的弹性布局子项配置，省略固定的 `kind` 字段，保留 `IRFlexLayoutItem` 的伸缩与对齐字段，并将 `child` 放宽为任意 Vanilla 子图形输入':
    'Item options for `flexLayout` without the fixed `kind` field. Retains the flex and alignment fields of `IRFlexLayoutItem` and accepts any Vanilla drawing input as `child`',
  '放入当前布局槽位的单个子图形输入（如节点、路径、作用域或嵌套嵌入组件）':
    'One drawing input for this slot, such as a node, path, scope or nested embed',
  '弹性布局的 Vanilla 嵌入适配器': 'Vanilla embed adapter for Flex',
  '在场景归一化阶段将 `FlexLayoutOptions` 中的直属子项转换为 Core IR，生成弹性布局复合节点，\n同时注册 `flexLayoutProvider`、汇总子级依赖并转发 `guides` 等运行时输入':
    'During scene normalization, converts direct items in `FlexLayoutOptions` to Core IR, creates the flex composite, registers `flexLayoutProvider`, collects child dependencies and forwards runtime inputs such as `guides`',
  '创建 Flex 布局的源 IR 对象，保留调用方省略的可选字段与简写形式':
    'Creates Flex source IR, preserving omitted optional fields and shorthand',
  '供 `createFlexLayout` 使用的输入配置，省略固定的 `namespace` 与 `type` 字段，其余可选字段在 Schema 解析阶段补全默认值':
    'Input to `createFlexLayout` without the fixed `namespace` and `type` fields. Schema parsing supplies defaults for omitted optional fields',
  'Flex 容器与子项配置，省略的可选字段在 Schema 校验解析时补全默认值':
    'Flex container and item configuration. Schema parsing supplies defaults for omitted optional fields',
  '包含布局命名空间与 `flex` 类型的 `IRFlexLayout` 对象':
    'An `IRFlexLayout` object with the layout namespace and `flex` type',
  '布局包在声明校验、几何求解与编译阶段抛出的结构化错误':
    'Structured error thrown by Layout during input validation, geometry solving or compilation',
  创建布局包结构化错误实例: 'Creates a structured Layout error',
  '包含错误码、错误描述与可选上下文详情的配置项': 'Error code, message and optional context',
  'Flex 布局编译产出的可序列化布局几何数据': 'Serializable geometry produced by compiling a Flex layout',
  'Flex 容器主轴剩余空间分配方式取值': 'Distribution of remaining space along the Flex main axis',
  'Flex 布局容器的可序列化源 IR 类型': 'Serializable source IR for a Flex container',
  '容器直属的 Flex 子项列表，按输入顺序决定绘制层级与分行次序':
    'Direct flex items in input order, which determines painting and line wrapping order',
  'Flex 布局子项的可序列化源 IR 类型': 'Serializable source IR for a flex item',
  '布局容器单轴尺寸策略的持久化 IR 类型': 'Persistent IR for a container’s sizing policy along one axis',
  '布局容器双轴尺寸策略的持久化 IR 类型': 'Persistent IR for a container’s sizing policies along both axes',
  'Flex、Grid、Overlay 与 Track 四类布局编译产物的判别联合类型':
    'Discriminated union of Flex, Grid, Overlay and Track compilation artifacts',
  '布局容器运行时 `guides` 选项的对象配置形式': 'Object configuration for a layout container’s runtime `guides` option',
  '显式指定辅助线绘制函数，并通过 `scope` 控制是否将同一绘制函数透传至后代布局容器':
    'Explicitly specifies the guide drawing function and uses `scope` to control whether it propagates to descendant layouts',
  '用于生成当前容器（以及 `subtree` 模式下后代布局容器）辅助图元的绘制函数':
    'Drawing function that produces guide primitives for this container (and descendant layouts when `scope` is `subtree`)',
  "辅助绘制的作用范围；`'self'` 仅作用于当前布局容器，`'subtree'` 同时向后代布局容器传递同一绘制函数":
    "Propagation scope for guide rendering: `'self'` applies only to this container, while `'subtree'` shares the same drawing function with descendant layouts",
  '布局容器运行时 `guides` 选项的输入形式': 'Runtime input for a layout container’s `guides` option',
  '可直接传入绘制函数（仅作用于当前容器），或传入 `LayoutGuideConfig` 配置对象以控制是否将同一绘制函数透传至后代布局容器':
    'Pass a drawing function for this container alone, or pass a `LayoutGuideConfig` object to control whether the function propagates to descendant layouts',
  内置布局辅助框支持独立开关与着色的可视化图层名称:
    'Built-in guide layers that can be enabled and colored independently',
  '传给 `createLayoutGuides` 的图层开关与配色配置': 'Layer visibility and color settings for `createLayoutGuides`',
  '未在 `layers` 中单独指定的图层是否默认显示；`true` 默认全部开启，`false` 默认全部关闭':
    'Whether layers not listed in `layers` are visible by default: `true` enables all unlisted layers and `false` hides them',
  '按图层单独覆写显示状态或颜色；`true` 启用并沿用容器主题色，`false` 隐藏该层，传入 `{ color }` 则启用并覆盖该层颜色':
    'Override visibility or color by layer. Use `true` for the container theme color, `false` to hide the layer or `{ color }` to show it in a custom color',
  '仅在编译期运行时调用，将返回的辅助图元绘制在布局内容下方':
    'Runs only during compilation and draws the returned guides beneath the layout content',
  '当前布局容器的编译产物，包含容器边界、子项槽位、行轨与间距等几何数据':
    'The current container’s compilation artifact, including bounds, item slots, lines, tracks and spacing',
  '当前容器分配到的辅助线外观配置，包含从主题色板选取的默认着色 `color`':
    'Guide appearance for this container, including the default `color` from the theme palette',
  根据布局容器编译产出的局部几何信息生成叠加辅助图元的绘制函数:
    'Drawing function that generates overlay guide primitives from a layout container’s compiled local geometry',
  叠加渲染在容器局部坐标系中的辅助图元列表: 'Guide elements drawn over the container in local coordinates',
  '构造 `RetikzLayoutError` 时传入的错误配置选项': 'Options for constructing `RetikzLayoutError`',
  'Flex 布局的复合组件定义，关联输入校验 Schema、编译管线与编译产物 Schema':
    'Flex composite definition linking the input schema, compilation pipeline and artifact schema',
  'Flex 容器的主轴排布方向': 'Direction of the Flex main axis',
  '向核心编译器注册 Flex 布局复合组件的依赖提供器': 'Dependency provider that registers Flex with the core compiler',
  'Flex 容器子项超出主轴空间时的换行策略': 'Wrapping policy for flex items that exceed the available main-axis space',
  子项在物理轴上的基础对齐方式: 'Basic item alignment along a physical axis',
  支持首行和末行基线的子项对齐方式: 'Item alignment including first and last baselines',
  容器在单条物理轴上的尺寸策略种类: 'Sizing policy for a container along one physical axis',
  '沿物理轴分配剩余空间的方式，拉伸作用于可伸展的行或轨道':
    'Distribution of free space along one physical axis; `stretch` applies to eligible lines or tracks',
  '预置的默认布局辅助框绘制函数，启用全部图层并使用当前容器的主题色着色':
    'Default guide function that enables all layers and uses the current container’s theme color',
  布局子项所属容器的种类标识: 'Kind of container that owns the layout item',
  内容超出容器分配区域时的视觉溢出策略: 'Visual overflow policy for content outside the container’s allocation',
  布局包用于区分错误类别的结构化错误码: 'Structured error codes for the Layout package',
  '创建内置的布局辅助框绘制函数，支持按图层控制显隐与自定义配色':
    'Creates a built-in guide function with per-layer visibility and color settings',
  '图层基准开关与按层覆写配置；省略时启用全部图层并统一使用当前容器的主题色':
    'Default layer visibility and per-layer overrides. When omitted, all layers are visible using the current container’s theme color',
  '可直接传入布局容器 `guides` 选项的 `LayoutGuides` 绘制函数':
    'A `LayoutGuides` function for the container’s `guides` option',
  '声明二维网格布局容器的 React 组件，按行列轨道排布子项并支持跨行跨列与自动放置':
    'React component that arranges items in rows and columns with spanning and automatic placement',
  '`GridLayout` 的组件属性，继承 `GridLayoutOptions` 的容器尺寸、行列轨道、自动放置、重叠策略、间距、对齐与辅助参考线配置':
    'Props for `GridLayout`, inheriting container size, row and column tracks, automatic placement, overlap policy, gaps, alignment and guides from `GridLayoutOptions`',
  '可直接放入 `@retikz/react` 的 `<Layout>` 或其他布局子项中；直属子元素须使用 `GridLayoutItem` 包裹':
    'Place it inside `<Layout>` from `@retikz/react` or inside another layout item. Wrap each direct child in `GridLayoutItem`',
  '网格布局的直属子元素，每项必须为 `GridLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）':
    'Direct children must be `GridLayoutItem` elements. Arrays and `Fragment` are supported; nullish values and booleans are ignored',
  '声明网格布局的单个直属子项，必须作为 `GridLayout` 的直接子元素使用':
    'Declares one grid item as a direct child of `GridLayout`',
  '`GridLayoutItem` 的组件属性，包含网格子项的行列起点与跨度、外边距及槽位对齐配置，以及内容来源':
    'Props for `GridLayoutItem`, including row and column starts and spans, margins, slot alignment and content source',
  '通过 `children` 传入恰好一个可绘制 JSX 元素，或通过 `ir` 直接传入已构建的 Core IR 节点，\n并在属性上配置该子项所在的行列位置、跨度及槽位内对齐方式':
    'Pass exactly one drawable JSX element via `children` or a prebuilt Core IR node via `ir`. Set the row, column, spans and alignment within the slot on the item',
  '当前子项在网格布局容器内的稳定标识，对应 IR 的 `key` 字段；省略时由布局引擎按位置自动生成，不会读取 React 保留的 `key` 属性':
    'Stable identifier within the grid container, mapped to the IR `key`. If omitted, the layout engine generates a positional key without reading React’s reserved `key` prop',
  '被直接渲染在 `GridLayout` 之外时抛出': 'Thrown when rendered directly outside `GridLayout`',
  '创建网格布局容器的 Vanilla 嵌入输入': 'Creates a Vanilla embed for a grid container',
  '传给 `gridLayout` 的网格布局容器配置，继承 `@retikz/layout` 的轨道定义、自动放置、重叠策略、间距与对齐选项，并支持辅助参考线与 Vanilla 子项输入':
    'Options for `gridLayout`. Inherits track definitions, automatic placement, overlap policy, gaps and alignment from `@retikz/layout` and accepts guides and Vanilla items',
  按声明顺序排列的网格布局直属子项列表: 'Direct grid items in declaration order',
  '容器箱体、行列轨道、自动放置、重叠策略、间距、对齐、辅助参考线及直属子项配置':
    'Container box, row and column tracks, automatic placement, overlap policy, gaps, alignment, guides and direct items',
  '传给 `gridLayout` 的网格布局子项配置，省略固定的 `kind` 字段，保留 `IRGridLayoutItem` 的行列定位与对齐字段，并将 `child` 放宽为任意 Vanilla 子图形输入':
    'Item options for `gridLayout` without the fixed `kind` field. Retains the placement and alignment fields of `IRGridLayoutItem` and accepts any Vanilla drawing input as `child`',
  '网格布局的 Vanilla 嵌入适配器': 'Vanilla embed adapter for Grid',
  '在场景归一化阶段将 `GridLayoutOptions` 中的直属子项转换为 Core IR，生成网格布局复合节点，\n同时注册 `gridLayoutProvider`、汇总子级依赖并转发 `guides` 等运行时输入':
    'During scene normalization, converts direct items in `GridLayoutOptions` to Core IR, creates the grid composite, registers `gridLayoutProvider`, collects child dependencies and forwards runtime inputs such as `guides`',
  '创建网格布局的可持久化输入节点，保留作者省略的字段与简写形式':
    'Creates a persistent grid input node, preserving omitted fields and shorthand',
  '调用 `createGridLayout` 创建网格布局输入时接受的作者配置，省略由工厂自动填充的命名空间与类型字段':
    'Options for `createGridLayout` without the namespace and type fields supplied by the factory',
  未填写的可选字段会在后续校验与解析阶段补齐默认值:
    'Validation and resolution supply defaults for omitted optional fields',
  网格容器及子项配置: 'Grid container and item configuration',
  '附带布局命名空间与 `grid` 类型标识的网格布局输入对象': 'Grid input with the layout namespace and `grid` type',
  '网格布局编译产物的数据结构，记录容器边界、子项网格位置、轨道几何与间距片段':
    'Grid compilation artifact containing container bounds, grid positions, track geometry and spacing segments',
  网格布局容器的完整输入类型: 'Complete input for a grid container',
  '作者声明的直属网格子项，按绘制顺序排列': 'Direct grid items in paint order',
  网格布局子项的输入类型: 'Input for a grid item',
  网格单轴放置配置的输入类型: 'Placement along one grid axis',
  网格轨道定义的输入类型: 'Input for a grid track definition',
  网格轨道宽度定义的输入类型: 'Input for a grid track breadth',
  网格布局编译产物中单条已求解轨道的几何信息: 'Geometry of a single resolved track in the grid compilation artifact',
  网格布局单个坐标轴允许解析的显式与隐式轨道总数上限:
    'Maximum combined number of explicit and implicit tracks along one grid axis',
  网格布局完全自动定位子项的填充方向: 'Placement direction for fully automatic grid items',
  '网格布局在核心编译管线中的复合节点定义，关联输入校验模式、编译函数与产物校验模式':
    'Grid composite definition linking the input schema, compilation function and artifact schema',
  用于向核心编译器注册网格布局复合节点的依赖提供者: 'Dependency provider that registers Grid with the core compiler',
  行列起点均显式指定的子项发生区域重叠时的处理策略: 'Overlap policy for items with explicit row and column starts',
  '声明叠放布局容器的 React 组件，在同一内容区域内按对齐或局部坐标叠加排布多个子项':
    'React component that layers items in a shared content area using alignment or local coordinates',
  '`OverlayLayout` 的组件属性，继承 `OverlayLayoutOptions` 的容器尺寸、默认对齐与辅助参考线配置':
    'Props for `OverlayLayout`, inheriting container size, default alignment and guides from `OverlayLayoutOptions`',
  '可直接放入 `@retikz/react` 的 `<Layout>` 或其他布局子项中；直属子元素须使用 `OverlayLayoutItem` 包裹':
    'Place it inside `<Layout>` from `@retikz/react` or inside another layout item. Wrap each direct child in `OverlayLayoutItem`',
  '叠放布局的直属子元素，每项必须为 `OverlayLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）':
    'Direct children must be `OverlayLayoutItem` elements. Arrays and `Fragment` are supported; nullish values and booleans are ignored',
  '声明叠放布局的单个直属子项，必须作为 `OverlayLayout` 的直接子元素使用':
    'Declares one overlay item as a direct child of `OverlayLayout`',
  '`OverlayLayoutItem` 的组件属性，包含叠放子项的对齐或绝对定位模式、偏移、层级、尺寸参与策略及外边距配置，以及内容来源':
    'Props for `OverlayLayoutItem`, including aligned or positioned placement, offset, stacking order, size participation, margins, and content source',
  '通过 `children` 传入恰好一个可绘制 JSX 元素，或通过 `ir` 直接传入已构建的 Core IR 节点，\n并在属性上配置该子项的对齐或定位模式、偏移量、绘制层级与容器尺寸参与策略':
    'Pass exactly one drawable JSX element via `children` or a prebuilt Core IR node via `ir`. Set alignment or position, offset, paint order and size participation on the item',
  '当前子项在叠放布局容器内的稳定标识，对应 IR 的 `key` 字段；省略时由布局引擎按位置自动生成，不会读取 React 保留的 `key` 属性':
    'Stable identifier within the overlay container, mapped to the IR `key`. If omitted, the layout engine generates a positional key without reading React’s reserved `key` prop',
  '被直接渲染在 `OverlayLayout` 之外时抛出': 'Thrown when rendered directly outside `OverlayLayout`',
  '创建叠放布局容器的 Vanilla 嵌入输入': 'Creates a Vanilla embed for an overlay container',
  '传给 `overlayLayout` 的叠放布局容器配置，继承 `@retikz/layout` 的容器箱体与默认对齐选项，并支持辅助参考线与 Vanilla 子项输入':
    'Options for `overlayLayout`. Inherits container box and default alignment settings from `@retikz/layout` and accepts guides and Vanilla items',
  按声明顺序排列的叠放布局直属子项列表: 'Direct overlay items in declaration order',
  '容器箱体、默认对齐、辅助参考线及直属子项配置': 'Container box, default alignment, guides and direct items',
  '传给 `overlayLayout` 的叠放布局子项配置，省略固定的 `kind` 字段，保留 `IROverlayLayoutItem` 的定位、偏移与层级字段，并将 `child` 放宽为任意 Vanilla 子图形输入':
    'Item options for `overlayLayout` without the fixed `kind` field. Retains the placement, offset and stacking fields of `IROverlayLayoutItem` and accepts any Vanilla drawing input as `child`',
  '叠放布局的 Vanilla 嵌入适配器': 'Vanilla embed adapter for Overlay',
  '在场景归一化阶段将 `OverlayLayoutOptions` 中的直属子项转换为 Core IR，生成叠放布局复合节点，\n同时注册 `overlayLayoutProvider`、汇总子级依赖并转发 `guides` 等运行时输入':
    'During scene normalization, converts direct items in `OverlayLayoutOptions` to Core IR, creates the overlay composite, registers `overlayLayoutProvider`, collects child dependencies and forwards runtime inputs such as `guides`',
  '创建叠放布局的可持久化输入节点，保留作者省略的字段与简写形式':
    'Creates a persistent overlay input node, preserving omitted fields and shorthand',
  '调用 `createOverlayLayout` 创建叠放布局输入时接受的作者配置，省略由工厂自动填充的命名空间与类型字段':
    'Options for `createOverlayLayout` without the namespace and type fields supplied by the factory',
  '作者声明的直属叠放子项，按稳定标识顺序排列': 'Direct overlay items in stable identity order',
  叠放容器及子项配置: 'Overlay container and item configuration',
  '附带布局命名空间与 `overlay` 类型标识的叠放布局输入对象':
    'Overlay input with the layout namespace and `overlay` type',
  叠放布局容器的完整输入类型: 'Complete input for an overlay container',
  叠放布局子项的输入类型: 'Input for an overlay item',
  叠放子项放置配置的输入类型: 'Placement settings for an overlay item',
  '叠放布局编译产物的数据结构，记录容器边界与各子项的定位和锚点解析结果':
    'Overlay compilation artifact containing container bounds, item positions and resolved anchors',
  叠放子项是否参与容器固有尺寸计算: 'Whether an overlay item contributes to the intrinsic size of its container',
  '叠放布局在核心编译管线中的复合节点定义，关联输入校验模式、编译函数与产物校验模式':
    'Overlay composite definition linking the input schema, compilation function and artifact schema',
  用于向核心编译器注册叠放布局复合节点的依赖提供者: 'Dependency provider that registers Overlay with the core compiler',
  叠放布局子项的放置模式: 'Placement mode for an overlay item',
  导致当前错误的原始异常或值: 'Original exception or value that caused this error',
  错误分类代码: 'Error classification code',
  与错误代码关联的结构化详情: 'Structured details associated with the error code',
  面向调用方的错误消息: 'Caller-facing error message',
  'Layout 复合组件在 Core 中注册使用的命名空间': 'Composite namespace under which Layout containers register with Core',
  布局产物中间距区域的语义类型: 'Semantic kind of a spacing segment in a layout artifact',
  '布局容器通用盒模型配置的持久化 IR 类型': 'Persistent IR for the shared box contract of a layout container',
  补全默认策略并展开四边内边距后的规范化布局容器盒模型配置:
    'Canonical container box configuration with default policies applied and four-sided padding expanded',
  已补齐两个轴的容器尺寸策略: 'Container sizing policies resolved for both physical axes',
  水平轴容器尺寸策略: 'Horizontal container sizing policy',
  垂直轴容器尺寸策略: 'Vertical container sizing policy',
  已展开为四边数值的容器内边距: 'Container padding expanded into four-sided numeric insets',
  '布局子项通用字段的持久化 IR 类型': 'Persistent IR for the shared base fields of a layout item',
  'Flex、Grid 与 Overlay 三类布局子项持久化 IR 的联合类型':
    'Union of persistent source IR item types for Flex, Grid, and Overlay layouts',
  '补全布局容器的默认双轴尺寸策略、溢出策略，并将内边距展开为四边数值':
    'Resolves default container sizing and overflow policies and expands padding into four-sided insets',
  '未指定轴尺寸策略时默认采用内容驱动尺寸，未指定内边距时四边默认为 `0`，未指定溢出策略时默认为可见':
    'Defaults omitted axis sizing policies to content sizing, omitted padding to `0` on all sides, and omitted overflow to visible',
  作者声明的布局容器盒模型配置: 'Authored container box configuration',
  补全全部默认值并展开内边距后的规范化容器盒模型配置:
    'Canonical container box configuration with all defaults applied and padding expanded',
  '结合容器尺寸策略、子内容尺寸贡献与父布局提案求解容器在单条轴上的分配尺寸':
    'Resolves a container’s allocation size along one physical axis from its sizing policy, content contributions, and parent proposal',
  '固定策略直接采用作者指定值；填充策略要求父提案提供有限可用空间并按作者上下限钳制；内容策略则依据父提案类型选取最小贡献、自然贡献或精确值，在应用作者上下限后与父级范围约束取交集钳制':
    'Fixed sizing uses the authored value directly; fill requires a finite parent allocation clamped to authored bounds; content chooses the minimum contribution, natural contribution, or exact proposal value, clamps to authored bounds, and intersects with any parent range',
  求解容器在单条物理轴上最终分配尺寸所需的输入参数:
    'Inputs required to resolve a container’s allocation size along one physical axis',
  当前求解的水平或垂直轴: 'Horizontal or vertical axis being resolved',
  作者声明的当前轴尺寸策略: 'Authored sizing policy for this axis',
  父布局传入的尺寸提案: 'Sizing proposal provided by the parent layout',
  子内容对当前轴的最小尺寸贡献: 'Minimum content size contribution along this axis',
  子内容对当前轴的自然尺寸贡献: 'Natural content size contribution along this axis',
  '轴方向、作者尺寸策略、父布局提案以及子内容的最小与自然尺寸贡献':
    'Axis direction, authored sizing policy, parent proposal, and minimum and natural content contributions',
  '容器在当前轴的最终分配尺寸，以及父提案提供的有限可用空间（若存在）':
    'Resolved allocation size for this axis and the finite parent space when available',
  '当尺寸贡献非有限非负，或填充策略缺少有限父级空间时抛出 `RetikzLayoutErrorCode.GeometryInvalid`':
    'Thrown with `RetikzLayoutErrorCode.GeometryInvalid` when a contribution is non-finite or negative, or when fill lacks a finite parent allocation',
  容器在单条物理轴上的最终分配尺寸与父级提供的有限可用空间:
    'Resolved allocation size along one axis and the optional finite space supplied by the parent proposal',
  当前轴最终确定的容器分配尺寸: 'Final resolved allocation size along this axis',
  '父布局提案提供的有限尺寸或尺寸上限；当父提案为固有尺寸模式时省略':
    'Finite size or upper bound from the parent proposal; omitted for intrinsic proposals',
  '从容器分配矩形中扣除四边内边距，得到内部内容区域矩形':
    'Subtracts four-sided padding from a container allocation rectangle to produce the inner content rectangle',
  '当内边距之和大于分配尺寸时，对应方向的宽高会被钳制为 `0`':
    'Clamps width or height to `0` if padding exceeds the allocation size along that axis',
  容器的外部分配矩形: 'Outer container allocation rectangle',
  容器的四边内边距: 'Four-sided container padding insets',
  扣除内边距后的容器内容矩形: 'Inner content rectangle after subtracting padding',
  '当输入产生非有限坐标或无效尺寸时抛出 `RetikzLayoutErrorCode.GeometryInvalid`':
    'Thrown with `RetikzLayoutErrorCode.GeometryInvalid` if the input produces non-finite coordinates or invalid dimensions',
  '根据容器内容区域、目标点、自身参考支点与额外偏移计算定位槽位矩形':
    'Computes a positioned slot rectangle from a content box, local target point, self reference point, and extra offset',
  '将槽位自身的参考支点（命名锚点、归一化比例或局部坐标）对齐到内容区内的目标坐标并叠加物理偏移量，输出容器局部坐标系下的槽位边界':
    'Aligns the slot’s self reference point (named anchor, normalized fraction, or local position) to the target point inside the content box, applies the physical offset, and returns slot bounds in container-local coordinates',
  '根据容器内容区域、目标点、自身参考支点与偏移量计算定位槽位所需的输入参数':
    'Inputs for computing a positioned slot rectangle from content bounds, target point, self reference point, and offset',
  提供局部原点的容器内容矩形: 'Container content rectangle providing the local origin',
  相对内容矩形原点的目标位置: 'Target position relative to the content rectangle origin',
  目标相对内容原点的水平坐标: 'Horizontal target coordinate relative to the content origin',
  目标相对内容原点的垂直坐标: 'Vertical target coordinate relative to the content origin',
  '槽位自身的参考支点，支持 9 宫格命名锚点、归一化比例或局部绝对坐标':
    'Self reference point on the slot: a 9-point named anchor, normalized fraction, or local slot position',
  定位后额外应用的物理偏移: 'Additional physical offset applied after placement',
  额外水平偏移量: 'Additional horizontal offset',
  额外垂直偏移量: 'Additional vertical offset',
  被定位槽位的固定宽高: 'Fixed width and height of the positioned slot',
  槽位宽度: 'Slot width',
  槽位高度: 'Slot height',
  '容器内容区域、目标点、自身参考支点、偏移量与槽位尺寸':
    'Content box, target point, self reference point, offset, and slot dimensions',
  定位槽位自身参考点对象形式的取值模式: 'Object-form discriminator for a positioned slot self reference point',
  定位槽位自身参考点对象形式的取值: 'Object-form kind values for a positioned slot self reference point',
  相对槽位左上角的局部绝对坐标: 'Local absolute coordinates relative to the slot top-left corner',
  按槽位宽高归一化的比例坐标: 'Normalized fraction coordinates relative to the slot width and height',
  '定位槽位自身参考支点的持久化 IR 类型': 'Persistent IR type for a positioned slot self reference point',
  按相对内容区域起点的局部坐标与子项自身参考支点定位:
    'Position by local coordinates relative to the content-box start and a child slot self reference point',
  容器局部坐标系下的定位槽位矩形: 'Positioned slot rectangle in container-local coordinates',
  '当计算得到的原点坐标非有限或槽位宽高非有限非负时抛出 `RetikzLayoutErrorCode.GeometryInvalid`':
    'Thrown with `RetikzLayoutErrorCode.GeometryInvalid` if the resulting origin is non-finite or slot dimensions are invalid',
  '按输入顺序使用 Neumaier 补偿求和算法计算一组有限数值的和，降低浮点累加误差':
    'Sums finite numbers in input order using Neumaier compensated summation to reduce floating-point accumulation error',
  待累加的有限数值列表: 'Finite numbers to sum',
  补偿求和后的有限累加结果: 'Compensated finite sum',
  '当累加结果溢出为非有限数时抛出 `RetikzLayoutErrorCode.GeometryInvalid`':
    'Thrown with `RetikzLayoutErrorCode.GeometryInvalid` if the accumulated sum overflows to a non-finite value',
  '可提交给布局探测的子项输入，可以是原始 IR 子节点或已绑定上下文的复合子节点句柄':
    'Child input accepted by layout probes: either a raw IR child or a context-bound composite child handle',
  子项在最小尺寸与自然尺寸两种固有提案下的布局测量结果:
    'Layout probe results for a child under both minimum and natural intrinsic proposals',
  最小尺寸提案下的测量结果: 'Probe result under the minimum intrinsic proposal',
  自然尺寸提案下的测量结果: 'Probe result under the natural intrinsic proposal',
  '子项完成最终定位后的布局结果、槽位边界、平移量与通用布局产物':
    'Final layout result, slot bounds, translation, and base artifact for a placed child',
  最终采用的子元素布局结果: 'Final selected layout result for the child',
  父布局为该子元素分配的槽位边界: 'Slot bounds assigned to the child by the parent layout',
  将真实分配边界定位到父槽位的平移量: 'Translation that positions the child’s allocation bounds into the parent slot',
  水平平移量: 'Horizontal translation',
  垂直平移量: 'Vertical translation',
  '包含身份、槽位、边界与平移的基础布局产物；仅在 `context.shouldCaptureArtifacts` 开启时生成':
    'Base layout artifact carrying identity, slot, bounds, and translation; generated only when `context.shouldCaptureArtifacts` is enabled',
  构造水平与垂直双轴一致的固有尺寸提案: 'Builds a two-axis intrinsic layout proposal with the same mode on both axes',
  '固有尺寸测量模式，指定请求最小尺寸或自然尺寸':
    'Intrinsic measurement mode requesting either minimum or natural size',
  双轴均为对应固有尺寸模式的布局提案: 'Layout proposal using the requested intrinsic mode on both axes',
  根据槽位矩形的宽高构造水平与垂直双轴的精确尺寸提案:
    'Builds a two-axis exact layout proposal from a slot rectangle’s width and height',
  提供目标宽高的槽位矩形: 'Slot rectangle providing the target width and height',
  双轴均为精确尺寸模式的布局提案: 'Layout proposal using exact sizing on both axes',
  '对子项执行一次必须成功的布局探测，探测失败时直接通过编译上下文上报原始错误':
    'Runs a required layout probe for a child and raises the original failure through the compile context if probing fails',
  当前复合组件的编译上下文: 'Compile context of the current composite',
  待探测的子节点或已绑定子节点句柄: 'Raw IR child or bound child handle to probe',
  传递给子项的双轴布局提案: 'Two-axis layout proposal passed to the child',
  子项在给定提案下的布局结果: 'Resolved layout result for the child under the given proposal',
  '分别以最小尺寸和自然尺寸两种固有提案探测子项，获取其基础尺寸表现':
    'Probes a child with both minimum and natural intrinsic proposals to capture its intrinsic sizing profile',
  待测量的子节点或已绑定子节点句柄: 'Raw IR child or bound child handle to measure',
  包含最小尺寸与自然尺寸两组布局结果的对象: 'Object containing both minimum and natural layout results',
  '按最终槽位完成子项布局探测、平移量计算与按需通用子项产物构造':
    'Finalizes a child’s placement by probing its slot when needed, computing its translation, and building the base item artifact on demand',
  '若未提供 `input.existingResult`，会以槽位宽高发起一次精确尺寸探测；随后计算将子项分配边界起点对齐到槽位起点所需的平移量，仅在 `input.context.shouldCaptureArtifacts` 开启时生成 `baseArtifact`':
    'If `input.existingResult` is omitted, probes the child with an exact proposal matching `slotBounds`, then computes the translation from the child’s allocation origin to the slot origin and builds `baseArtifact` only when `input.context.shouldCaptureArtifacts` is enabled',
  '编译上下文、子项句柄、最终槽位矩形、有效键、来源索引及可选的已缓存布局结果':
    'Compile context, child handle, final slot rectangle, effective key, source index, and optional cached layout result',
  '包含布局结果、槽位边界、平移量与按需生成的基础布局产物的放置结果':
    'Placement record containing the layout result, slot bounds, translation, and optional base artifact',
  '重放已定位的子项列表，并按容器溢出策略建立包含必要裁剪的布局作用域':
    'Replays placed children with their translations and wraps them in a layout scope applying the container overflow clip when needed',
  已确定布局结果与平移量的子项列表: 'Placed children with resolved layout results and translations',
  '容器自身的分配矩形，用于裁剪模式下确定裁剪范围':
    'Container allocation rectangle used to define the clip region when overflow is clipped',
  容器的视觉溢出策略: 'Container visual overflow policy',
  包含全部重放子项的容器复合子节点: 'Composite scope child containing all replayed children',
  容器局部坐标系下的布局产物矩形: 'Layout artifact rectangle in container-local coordinates',
  布局产物中记录的固定间距或分布间距区域: 'Fixed gap or distributed free-space segment recorded in a layout artifact',
  各类布局容器子项共用的定位与边界观测产物:
    'Shared observable placement and bounds artifact for items across layout containers',
  各类布局容器共用的分配区域与内容区域观测产物:
    'Shared observable allocation and content bounds artifact across layout containers',
  'Flex、Grid、Overlay 与 Track 四类布局子项持久化 IR 的联合类型':
    'Union of persistent IR item types across Flex, Grid, Overlay and Track layouts',
  '布局轨道尺寸定义的持久化 IR 类型': 'Persistent IR for a layout track size definition',
  '布局轨道单端宽度定义的持久化 IR 类型': 'Persistent IR for a layout track breadth definition',
  布局编译产物中单条已求解轨道的几何信息: 'Geometry of a single resolved track in a layout compilation artifact',
  布局单个坐标轴允许解析的显式与隐式轨道总数上限:
    'Maximum combined number of explicit and implicit tracks along one layout axis',
  多槽轨道布局容器: 'Multi-slot track flow layout container',
  '声明多槽轨道布局容器的 React 组件，按轨道同步多槽条目宽度并支持整条自动折列或折行':
    'React component that synchronizes multi-slot item track widths and wraps whole items across columns or rows',
  '直属子元素须使用 `TrackLayoutItem` 包裹；条目内直接子元素按序映射为槽位，显式空槽或单槽对齐覆写使用 `TrackLayoutSlot`':
    'Wrap each direct child in `TrackLayoutItem`; direct item children map sequentially to slots, and use `TrackLayoutSlot` for explicit empty slots or per-slot horizontal alignment overrides',
  '`TrackLayout` 的组件属性，继承 `TrackLayoutOptions` 的方向、折列、轨道作用域、轨道定义、间距、对齐与辅助参考线配置':
    'Props for `TrackLayout`, inheriting direction, wrapping, track scope, track definitions, gaps, alignment and guides from `TrackLayoutOptions`',
  '轨道布局的直属条目，每项必须为 `TrackLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）':
    'Direct children must be `TrackLayoutItem` elements. Arrays and `Fragment` are supported; nullish values and booleans are ignored',
  '声明多槽轨道布局的单个条目，必须作为 `TrackLayout` 的直接子元素使用':
    'Declares one multi-slot item as a direct child of `TrackLayout`',
  '`TrackLayoutItem` 的组件属性，包含条目的稳定标识、外边距、条目级纵轴对齐及按序对应槽位的子元素':
    'Props for `TrackLayoutItem`, including stable identity, margins, item-level vertical alignment and ordered slot children',
  '当前条目在轨道容器内的稳定标识，对应 IR 的 `key` 字段；省略时由布局引擎按位置自动生成，不会读取 React 保留的 `key` 属性':
    'Stable identifier within the track container, mapped to the IR `key`. If omitted, the layout engine generates a positional key without reading React’s reserved `key` prop',
  '按从左到右顺序映射到槽位 `0..k-1` 的直接 JSX 子元素（透明展开 `Fragment` 与数组，忽略直接 `null`/`undefined`/布尔值；显式空槽或单槽覆写使用 `TrackLayoutSlot`）':
    'Direct JSX children mapped left-to-right to slots `0..k-1` (`Fragment` and arrays flatten transparently; direct nullish and boolean values are ignored; use `TrackLayoutSlot` for empty slots or per-slot overrides)',
  '被直接渲染在 `TrackLayout` 之外时抛出': 'Thrown when rendered directly outside `TrackLayout`',
  '声明多槽轨道条目中的单个显式槽位，必须作为 `TrackLayoutItem` 的直接子元素使用':
    'Declares one explicit slot inside a `TrackLayoutItem`',
  '省略 `children` 与 `ir` 时表示显式空槽占位；提供单槽内容时可附带 `justify` 覆写该槽的水平对齐方式':
    'Omit both `children` and `ir` for an explicit empty slot; provide slot content with optional `justify` to override horizontal alignment',
  '`TrackLayoutSlot` 的组件属性，静态限定为空槽、`children` 或 `ir` 三种互斥形态，并支持覆写单槽水平对齐':
    'Props for `TrackLayoutSlot`, statically enforcing three mutually exclusive forms (empty, `children` or `ir`) with optional per-slot horizontal alignment',
  '可选的单槽水平对齐覆写，优先于轨道默认对齐':
    'Optional per-slot horizontal alignment override taking precedence over the track default',
  '省略 `children` 与 `ir` 表示显式空槽占位': 'Omit both `children` and `ir` to declare an explicit empty slot',
  '放入当前槽位的单个可绘制 JSX 子元素，与 `ir` 互斥':
    'A single drawable JSX child for this slot. Mutually exclusive with `ir`',
  '与 `children` 互斥': 'Mutually exclusive with `children`',
  '与 `ir` 互斥': 'Mutually exclusive with `ir`',
  '被直接渲染在 `TrackLayoutItem` 之外时抛出': 'Thrown when rendered directly outside `TrackLayoutItem`',
  '创建多槽轨道布局容器的 Vanilla 嵌入输入': 'Creates a Vanilla embed for a multi-slot track flow container',
  '传给 `trackLayout` 的多槽轨道布局容器配置，继承 `@retikz/layout` 的方向、折列、轨道作用域、轨道定义与间距对齐选项，并支持辅助参考线与 Vanilla 条目输入':
    'Options for `trackLayout`. Inherits direction, wrapping, track scope, track definitions, gaps and alignment from `@retikz/layout` and accepts guides and Vanilla items',
  按声明顺序排列的轨道布局直属条目列表: 'Direct track items in declaration order',
  '容器箱体、排布方向、折列、轨道作用域、槽轨道定义、间距、对齐、辅助参考线及多槽条目配置':
    'Container box, flow direction, wrapping, track scope, slot track definitions, gaps, alignment, guides and multi-slot items',
  '传给 `trackLayout` 的多槽轨道条目配置，省略固定的 `kind` 字段，保留 `IRTrackLayoutItem` 的标识、外边距与对齐字段，并将槽位放宽为 Vanilla 子图形输入':
    'Item options for `trackLayout` without the fixed `kind` field. Retains identity, margin and alignment fields of `IRTrackLayoutItem` and accepts Vanilla drawing inputs in `slots`',
  按从左到右排列的槽位输入列表: 'Ordered slot inputs from left to right',
  '传给 `trackLayout` 的单个槽位输入，支持直接 Vanilla 子图形、`null` 空槽或带水平对齐覆写的包装对象':
    'Single slot input for `trackLayout`: a direct Vanilla child, `null` for an empty slot or a wrapper object with optional horizontal alignment',
  '放入当前槽位的单个 Vanilla 子图形输入；为 `null` 时表示显式空槽占位':
    'One Vanilla drawing input for this slot, or `null` for an explicit empty slot',
  可选的单槽水平对齐覆写: 'Optional per-slot horizontal alignment override',
  '多槽轨道布局的 Vanilla 嵌入适配器': 'Vanilla embed adapter for TrackLayout',
  '在场景归一化阶段将 `TrackLayoutOptions` 中的多槽条目转换为 Core IR，生成轨道复合节点，\n同时注册 `trackLayoutProvider`、汇总槽位子级依赖并转发 `guides` 与多槽运行时输入绑定':
    'During scene normalization, converts multi-slot items in `TrackLayoutOptions` to Core IR, creates the track layout composite, registers `trackLayoutProvider`, collects slot dependencies and forwards `guides` and multi-slot runtime bindings',
  '创建轨道布局的持久化源 IR 对象，保留调用方省略的可选字段与简写形式':
    'Creates persistent TrackLayout source IR, preserving omitted optional fields and shorthand',
  '供 `createTrackLayout` 使用的输入配置，省略固定的 `namespace` 与 `type` 字段':
    'Input to `createTrackLayout` without the fixed `namespace` and `type` fields',
  轨道容器及多槽条目配置: 'TrackLayout container and multi-slot item configuration',
  '包含布局命名空间与 `track` 类型标识的 `IRTrackLayout` 对象':
    'An `IRTrackLayout` object with the layout namespace and `track` type',
  '轨道布局容器的完整持久化 IR 输入类型': 'Complete persistent IR input for a track layout container',
  '作者声明的直属轨道条目，按绘制顺序排列': 'Direct track layout items in paint order',
  '轨道多槽条目的持久化 IR 输入类型': 'Persistent IR input for a multi-slot track layout item',
  条目内按从左到右排列的槽位列表: 'Ordered slot list from left to right within the item',
  '轨道单槽轨道定义的持久化 IR 输入类型': 'Persistent IR input for one TrackLayout slot track definition',
  '轨道单槽内容的持久化 IR 输入类型': 'Persistent IR input for one TrackLayout slot',
  '槽位内的 Core 子图形节点；为 `null` 时表示显式空槽占位':
    'Core child graphic in this slot, or `null` for an explicit empty slot',
  轨道布局编译产物的完整观测数据:
    'TrackLayout compilation artifact containing container bounds, line geometry, resolved slot tracks, item slots and spacing segments',
  '轨道布局的复合组件定义，关联输入校验 Schema、编译管线与编译产物 Schema':
    'TrackLayout composite definition linking the input schema, compilation pipeline and artifact schema',
  用于向核心编译器注册轨道布局复合节点的依赖提供者:
    'Dependency provider that registers TrackLayout with the core compiler',
  轨道布局容器的条目排布方向: 'Primary item flow direction of a TrackLayout container',
  轨道布局主排布方向取值: 'Primary flow direction values for TrackLayout',
  '条目从上到下按列排布，超限时向右侧折列':
    'Items flow top-to-bottom in columns and wrap to the right when constrained',
  '条目从左到右按行排布，超限时向下方折行': 'Items flow left-to-right in rows and wrap downward when constrained',
  轨道布局容器主轴超限时的折列或折行策略: 'Whole-item wrapping policy when the primary axis is constrained',
  '轨道布局折行/折列策略取值': 'Wrapping policy values for TrackLayout',
  '不折列或不折行，所有条目保持在单条物理列或单条物理行内':
    'No wrapping; all items remain in a single physical column or row',
  主轴空间不足时按整条不可拆分地折至下一列或下一行:
    'Whole items wrap atomically to the next column or row when primary-axis space runs out',
  轨道布局内容驱动槽轨道的宽度对齐作用域: 'Synchronization scope for content-driven slot track widths',
  轨道布局轨道对齐作用域取值: 'Track width synchronization scope values for TrackLayout',
  全容器内所有条目的同号内容轨道统一按全局最宽对齐:
    'Synchronize matching content-driven slot tracks to the widest slot across the entire container',
  '垂直模式下各列独立按本列最宽对齐；水平模式下各条目按自身内容宽排布':
    'In vertical mode each column sizes tracks independently; in horizontal mode each item sizes to its own slot widths',
  'Layout 复合组件在 Core 中注册使用的类型标识': 'Composite type identifiers registered by Layout with Core',
  'Layout 复合组件类型标识取值': 'Composite type identifier values for Layout',
  一维弹性布局容器: 'One-dimensional flex layout container',
  二维网格轨道布局容器: 'Two-dimensional grid track layout container',
  共享区域叠放布局容器: 'Shared-region overlay layout container',
};

/** 复用布局宿主词典，未收录说明仍阻止生成 */
export const translateLayoutComponentApiReference = (source: string): string => {
  if (!/[\u3400-\u9fff]/u.test(source)) return source;
  if (translations[source]) return translations[source];

  return translateLayoutApiReference(source);
};
