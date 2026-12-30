/** Block 专属说明译文 */
const translations: Readonly<Partial<Record<string, string>>> = {
  'Block 部件家族的完整 Core 能力贡献，包含全部 Block 部件、表面、弹性/网格布局与路径裁剪提供者':
    'Complete Core provider contribution for the Block part family, including all Block parts, Surface, Flex/Grid layouts, and path clipping',
  '卡片式结构块外壳组件，对应 `@retikz/standard/block` 的 `block` 部件':
    'Card shell for the `block` part of `@retikz/standard/block`',
  '按声明顺序纵向堆叠 `BlockHeader`、`BlockContent`、`BlockFooter` 或其他绘图子元素，并可通过 `color` 与 `note` 为直接头部提供主题强调色与标题旁附注':
    'Stacks `BlockHeader`, `BlockContent`, `BlockFooter`, or other drawings vertically in author order. Use `color` for the direct header’s accent and `note` for a note beside its title.',
  '卡片主体内容区域组件，对应 `@retikz/standard/block` 的 `blockContent` 部件':
    'Card body for the `blockContent` part of `@retikz/standard/block`',
  '按声明顺序纵向堆叠 `BlockSection`、`BlockField` 或其他嵌入式绘图子元素，支持 `InputBlockRegionConfig` 中的外观与弹性布局配置':
    'Stacks `BlockSection`, `BlockField`, or other drawings vertically in author order. Accepts the appearance and flex layout settings in `InputBlockRegionConfig`.',
  '卡片辅助说明文本组件，对应 `@retikz/standard/block` 的 `blockDescription` 部件':
    'Supporting text for the `blockDescription` part of `@retikz/standard/block`',
  '默认采用淡化小字号并支持自动换行，通常紧随 `BlockTitle` 之后；说明内容可通过 `text` 属性或字符串 `children` 提供，两者互斥':
    'Usually follows `BlockTitle`. Defaults to small, muted text that wraps. Supply either `text` or string `children`, not both.',
  '卡片键值字段行组件，对应 `@retikz/standard/block` 的 `blockField` 部件':
    'Key-value row for the `blockField` part of `@retikz/standard/block`',
  '按左右双列或上下堆叠方式展示可选 `label` 与必填 `value`；指定 `id` 时会在首行左右边界自动提供 `in` 与 `out` 连线锚点':
    'Places an optional `label` and required `value` in two columns or a vertical stack. An `id` enables `in` and `out` anchors at the left and right edges of the first line.',
  '卡片底部区域组件，对应 `@retikz/standard/block` 的 `blockFooter` 部件':
    'Card footer for the `blockFooter` part of `@retikz/standard/block`',
  '默认横向排列并靠末端对齐放置操作项、状态标记或附加子图，支持 `InputBlockRegionConfig` 中的外观与弹性布局配置':
    'Places actions, status indicators, or drawings in an end-aligned row by default. Accepts appearance and flex layout settings from `InputBlockRegionConfig`.',
  '卡片头部区域组件，对应 `@retikz/standard/block` 的 `blockHeader` 部件':
    'Card header for the `blockHeader` part of `@retikz/standard/block`',
  '横向排布可选的 `prefix` 前置装饰、中间纵向堆叠的标题与说明 `children`，以及可选的 `suffix` 后置装饰；`prefix` 与 `suffix` 插槽各须解析为单个绘图元素':
    'Arranges an optional `prefix`, a vertical stack of title and description `children`, and an optional `suffix` horizontally. Each decoration must resolve to one drawing element.',
  '卡片内容分区组件，对应 `@retikz/standard/block` 的 `blockSection` 部件':
    'Card section for the `blockSection` part of `@retikz/standard/block`',
  '用于将一组字段或绘图归类并可选展示标题、行内摘要 `summary` 与底部附注 `footnote`；设置 `id` 后可作为连接线的起止目标':
    'Groups fields or drawings with an optional heading, inline `summary`, and `footnote`. Set `id` to use the section as a connection endpoint.',
  '卡片主标题文本组件，对应 `@retikz/standard/block` 的 `blockTitle` 部件':
    'Card title for the `blockTitle` part of `@retikz/standard/block`',
  '默认采用加粗与单行省略样式；标题内容可通过 `text` 属性或字符串 `children` 提供，两者互斥':
    'Defaults to bold text with single-line ellipsis. Supply either `text` or string `children`, not both.',
  '键值字段行组件 `BlockField` 的属性配置': 'Props for the `BlockField` key-value row',
  '直接对应 `@retikz/standard/block` 的 `InputBlockFieldConfig`，用于配置必填 `value`、可选 `label`、双列比例、排列方向与首行连线锚点外延距离':
    'Maps to `InputBlockFieldConfig` from `@retikz/standard/block`: required `value`, optional `label`, column ratio, direction, and first-line anchor outsets.',
  '可选的背景填充配置，绘制在内容层之下': 'Optional background fill behind the content',
  '可选的边框描边配置，绘制在内容层之上': 'Optional border stroke above the content',
  '面板背景、边框与溢出裁剪共用的圆角半径（用户坐标单位），实际绘制时自动限制不超过宽高的一半':
    'Corner radius in user units for the background, border, and clipping, capped at half the smaller dimension',
  '可选字段标签（纯文本或完整文本节点配置）；省略时仅渲染单列值文本':
    'Optional label as text or a full text node. Omit for a single value column.',
  '子元素视觉内容超出面板圆角边界时的处理方式，可选保持可见或按边界裁剪':
    'Whether content outside the rounded panel stays visible or is clipped',
  面板外边界与内部子元素之间的内边距: 'Padding between the outer panel edge and its children',
  '必填字段值（纯文本或完整文本节点配置）': 'Required value as text or a full text node',
  '卡片外壳组件 `Block` 的属性配置': 'Props for the `Block` card shell',
  '继承 `@retikz/standard/block` 的 `InputBlockConfig`，支持通过 `color` 指定头部主题强调色、通过 `note` 在直接头部标题旁显示附注，并将子项槽位映射为支持 `Fragment` 展开的 React `children`':
    'Extends `InputBlockConfig` from `@retikz/standard/block`. Use `color` for the header accent and `note` beside the direct header title. React `children` support `Fragment` expansion.',
  '卡片分区组件 `BlockSection` 及各预设分区组件共用的属性配置': 'Props shared by `BlockSection` and preset sections',
  '继承 `@retikz/standard/block` 的 `InputBlockSectionConfig`，支持配置分区标题、行内摘要 `summary`、底部附注 `footnote`、直接子字段默认排版以及 React `children`':
    'Extends `InputBlockSectionConfig` from `@retikz/standard/block` with a heading, inline `summary`, `footnote`, default layout for direct fields, and React `children`.',
  '显示在分区标题行末端的行内摘要，可传入纯文本或自定义子节点':
    'Text or a custom child at the end of the section heading row',
  '展示类定义的结构块组件，对应 `@retikz/standard/block` 的 `classBlock` 复合图元':
    'Class declaration component for the `classBlock` composite in `@retikz/standard/block`',
  '支持泛型参数、实例与静态成员、访问修饰符以及构造函数重载':
    'Supports generics, instance and static members, access modifiers, and constructor overloads.',
  '展示函数签名与逻辑区的结构块组件，对应 `@retikz/standard/block` 的 `functionBlock` 复合图元':
    'Signature and logic component for the `functionBlock` composite in `@retikz/standard/block`',
  '支持呈现泛型参数、形参列表、返回值与 `body` 逻辑区；`body` 可为纯文本、混合行项数组或分组子区，并允许直接嵌入 React 绘图元素':
    'Shows generics, parameters, return values, and a `body` containing text, mixed rows, or grouped sections. React drawings can be embedded directly.',
  '展示类实例运行时状态的结构块组件，对应 `@retikz/standard/block` 的 `instanceBlock` 复合图元':
    'Runtime state component for the `instanceBlock` composite in `@retikz/standard/block`',
  '支持呈现所属类名、实际属性值、构造调用记录及成员方法':
    'Shows the class name, property values, constructor calls, and methods.',
  '展示独立逻辑规则、处理阶段或状态流转的结构块组件，对应 `@retikz/standard/block` 的 `logicBlock` 复合图元':
    'Standalone rules, stages, or state transitions using the `logicBlock` composite in `@retikz/standard/block`',
  '通过 `body` 组织纯文本、结构化键值字段、分组子区或直接嵌入的 React 绘图元素':
    'Use `body` to arrange text, key-value fields, grouped sections, or embedded React drawings.',
  '展示模块或目录结构的结构块组件，对应 `@retikz/standard/block` 的 `moduleBlock` 复合图元':
    'Module or directory component for the `moduleBlock` composite in `@retikz/standard/block`',
  '支持呈现外部导入、嵌套子模块、公开导出以及内部实现成员':
    'Shows imports, nested modules, public exports, and internal members.',
  '展示具体对象实例属性、当前值及可选方法与泛型参数的结构块组件':
    'Displays object properties and current values, with optional methods and generics.',
  '对应 `@retikz/standard/block` 的 `objectBlock` 复合图元':
    'Maps to the `objectBlock` composite in `@retikz/standard/block`',
  '展示分发包结构的结构块组件，对应 `@retikz/standard/block` 的 `packageBlock` 复合图元':
    'Distribution package component for the `packageBlock` composite in `@retikz/standard/block`',
  '支持呈现上游依赖、子路径入口、内部子模块以及包级公开导出':
    'Shows dependencies, subpath entries, internal modules, and package exports.',
  '展示类型声明的结构块组件，对应 `@retikz/standard/block` 的 `typeBlock` 复合图元':
    'Type declaration component for the `typeBlock` composite in `@retikz/standard/block`',
  '支持通过 `definition` 展示类型表达式，或通过 `attributes` 与 `methods` 展示结构成员，两种形态互斥':
    'Use either a type expression in `definition` or structural members in `attributes` and `methods`, not both.',
  '创建结构块根容器的 Vanilla 嵌入节点，用于组合头部、内容区、分区或底部并承载外框、布局与子图元':
    'Create a Vanilla block shell with layout, frame, and children such as a header, body, sections, or footer',
  '创建结构块头部区域的 Vanilla 嵌入节点，用于承载主标题、辅助说明或自定义头部子图元':
    'Create a Vanilla header for a title, description, or custom drawings',
  '创建结构块主体内容区域的 Vanilla 嵌入节点，用于在块内组织分区、字段行或任意子图元':
    'Create a Vanilla body for sections, field rows, or drawings',
  '创建结构块底部区域的 Vanilla 嵌入节点，用于放置脚注、状态摘要或底部补充子图元':
    'Create a Vanilla footer for notes, status summaries, or additional drawings',
  '创建结构块主标题的 Vanilla 嵌入节点，通常置于 `blockHeader` 内展示实体的核心名称':
    'Create a Vanilla title, usually inside `blockHeader` to name the entity',
  '创建结构块辅助说明文本的 Vanilla 嵌入节点，通常置于 `blockHeader` 内补充摘要或副标题':
    'Create a Vanilla description, usually inside `blockHeader` as a summary or subtitle',
  '创建结构块分组分区的 Vanilla 嵌入节点，支持可选标题、脚注、字段排布方向以及内部字段或子图元':
    'Create a Vanilla section with optional heading, footnote, field direction, and fields or drawings',
  '创建结构块键值字段行的 Vanilla 嵌入节点，用于展示带可选标签与值的结构化条目并支持通过 `id` 建立连线':
    'Create a Vanilla value row with an optional label and an `id` for connections',
  '创建具体对象结构块的 Vanilla 嵌入节点，用于展示实例属性、当前值以及可选的方法与泛型参数':
    'Create a Vanilla object block showing object properties, current values, and optional methods and generics',
  '对象结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识':
    'Options for the object block. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `objectBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `objectBlock` IR':
    'Embed bound to `objectBlockInputEmbedAdapter`. Scene normalization expands it to `objectBlock` IR.',
  '创建类型声明结构块的 Vanilla 嵌入节点，支持通过类型表达式或结构成员列表展示类型定义':
    'Create a Vanilla type block showing a type expression or a list of structural members',
  '类型结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识':
    'Options for the type block. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `typeBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `typeBlock` IR':
    'Embed bound to `typeBlockInputEmbedAdapter`. Scene normalization expands it to `typeBlock` IR.',
  '创建类定义结构块的 Vanilla 嵌入节点，用于展示实例与静态成员、访问修饰符、泛型参数及构造函数':
    'Create a Vanilla class block showing instance and static members, access modifiers, generics, and constructors',
  '类结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识':
    'Options for the class block. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `classBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `classBlock` IR':
    'Embed bound to `classBlockInputEmbedAdapter`. Scene normalization expands it to `classBlock` IR.',
  '创建类实例结构块的 Vanilla 嵌入节点，用于展示运行时属性值、所属类名、构造调用及成员方法':
    'Create a Vanilla instance block showing runtime property values, the class name, constructor calls, and methods',
  '实例结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识':
    'Options for the instance block. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `instanceBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `instanceBlock` IR':
    'Embed bound to `instanceBlockInputEmbedAdapter`. Scene normalization expands it to `instanceBlock` IR.',
  '创建函数结构块的 Vanilla 嵌入节点，用于展示泛型参数、形参列表、返回值及可嵌入子图的逻辑区':
    'Create a Vanilla function block showing generics, parameters, return values, and logic with embedded drawings',
  '函数结构块配置，其中 `body` 可混排纯文本、结构化字段与 Vanilla 子图元；指定 `id` 时同时作为嵌入与节点标识':
    'Options for the function block. `body` can mix text, structured fields, and Vanilla drawings. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `functionBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `functionBlock` IR 并归一化逻辑区内的子图元':
    'Embed bound to `functionBlockInputEmbedAdapter`. Scene normalization expands it to `functionBlock` IR and normalizes drawings in the body.',
  '创建独立逻辑结构块的 Vanilla 嵌入节点，用于展示规则、阶段或状态流转并支持在逻辑区内嵌入子图元':
    'Create a Vanilla logic block showing rules, stages, or state transitions with embedded drawings',
  '逻辑结构块配置，其中 `body` 可混排纯文本、结构化字段与 Vanilla 子图元；指定 `id` 时同时作为嵌入与节点标识':
    'Options for the logic block. `body` can mix text, structured fields, and Vanilla drawings. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `logicBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `logicBlock` IR 并归一化逻辑区内的子图元':
    'Embed bound to `logicBlockInputEmbedAdapter`. Scene normalization expands it to `logicBlock` IR and normalizes drawings in the body.',
  '创建分发包结构块的 Vanilla 嵌入节点，用于展示上游依赖、子路径入口、内部子模块与包级公开导出':
    'Create a Vanilla package block showing dependencies, subpath entries, internal modules, and package exports',
  '分发包结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识':
    'Options for the package block. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `packageBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `packageBlock` IR':
    'Embed bound to `packageBlockInputEmbedAdapter`. Scene normalization expands it to `packageBlock` IR.',
  '创建模块结构块的 Vanilla 嵌入节点，用于展示外部导入、子模块、公开导出与内部实现成员':
    'Create a Vanilla module block showing imports, submodules, public exports, and internal members',
  '模块结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识':
    'Options for the module block. An explicit `id` identifies both the embed and the compiled node.',
  '绑定 `moduleBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `moduleBlock` IR':
    'Embed bound to `moduleBlockInputEmbedAdapter`. Scene normalization expands it to `moduleBlock` IR.',
  '卡片外壳 Schema，按声明顺序纵向堆叠子项并为头部前后缀装饰提供主题强调色':
    'Card shell schema: stacks children vertically in author order and supplies an accent for header decorations',
  '卡片头部区域 Schema，横向排布可选前置装饰、纵向内容栈与可选后置装饰':
    'Header schema: a row of optional leading decoration, stacked content, and optional trailing decoration',
  '卡片主体内容区 Schema，按声明顺序纵向堆叠分区及其他子图':
    'Body schema: stacks sections and drawings vertically in author order',
  '卡片底部区域 Schema，默认横向排列并靠末端对齐放置操作或附加子图':
    'Footer schema: an end-aligned row of actions or drawings by default',
  '卡片内容分区 Schema，支持可选标题、行内摘要、底部附注以及直接子字段的默认排版配置':
    'Section schema: optional heading, inline summary, footnote, and layout defaults for direct fields',
  '键值字段行 Schema，支持双列或上下堆叠排布，具名时在首行中点处提供 `in` 与 `out` 连线锚点':
    'Field schema: two columns or a vertical stack. Named rows expose `in` and `out` anchors halfway up the first line.',
  '卡片主标题文本 Schema，默认采用 14px、字重 600 与单行省略样式':
    'Title schema: defaults to 14px, weight 600, and single-line ellipsis',
  '卡片辅助说明文本 Schema，默认采用淡化小字号并支持自动换行，通常紧随主标题之后':
    'Description schema: small, muted, wrapping text that usually follows the title',
  '全部 Standard Block 结构部件按 `type` 区分的判别联合 Schema':
    'Union of Standard Block part schemas discriminated by `type`',
  '卡片外壳 `block` 的配置选项，在公共区域配置基础上支持指定头部主题色与标题旁附注':
    'Options for the `block` shell: shared region settings plus header accent and title note',
  '外壳内子节点类型，默认使用 Core `IRChild`': 'Child type inside the shell, defaulting to Core `IRChild`',
  "带 `'standard'` 命名空间的全部 Standard Block 结构部件联合 IR 类型":
    "Union of all Standard Block part IR nodes in the `'standard'` namespace",
  '校验代码块实体共用的块外框与基础元信息字段（名称、说明、头部图标与尾部装饰），不包含组件类型标识与直接子项':
    'Validate the shared entity shell and metadata (name, description, header icon, and trailing decoration), excluding discriminators and direct children',
  '校验可调用成员单个参数的描述性声明，包含名称、可选标记、类型文本与说明':
    'Validate a parameter name, optional flag, type text, and description',
  '校验可调用成员的描述性签名，包含有序参数列表、返回类型文本与补充说明':
    'Validate an ordered parameter list, return type text, and signature notes',
  '校验属性成员的声明信息，包含可选连线标识、名称、类型文本、可选与只读标记及说明':
    'Validate a property with an optional connection ID, name, type text, optional and read-only flags, and description',
  '校验用于展示行为说明的描述性逻辑区域，支持纯文本段落或有序步骤列表':
    'Validate a behavior description as prose or ordered steps',
  '校验方法成员的声明信息，包含可选连线标识、方法名、调用签名与可选行为逻辑描述':
    'Validate a method with an optional connection ID, name, signature, and optional behavior description',
  '自定义代码块实体的公共输入基类型，汇总块外框与通用元信息，并由具体实体补充固定的 `namespace` 与 `type`':
    'Base input for custom entities: shared shell and metadata plus a fixed `namespace` and `type` supplied by each entity',
  自定义代码块注册时使用的命名空间: 'Registration namespace for the custom block',
  命名空间内区分具体代码块的实体类型标识: 'Entity type within the namespace',
  代码块实体内部共享的视觉配色与字体配置: 'Colors and fonts shared within a code entity',
  '默认图标与强调装饰使用的颜色；未自定义时取当前主题的 `tokens.palette.categorical[0]`':
    'Color for default icons and accents; defaults to the theme’s `tokens.palette.categorical[0]`',
  "签名与方法名称等代码片段使用的字体族；未自定义时回退为 `'monospace'`":
    "Font family for signatures and method names; defaults to `'monospace'`",
  '辅助说明、类型文本与默认尾部装饰使用的弱化颜色；未自定义时取当前主题的 `tokens.color.foreground.muted`':
    'Muted color for descriptions, type text, and default trailing decorations; defaults to `tokens.color.foreground.muted`',
  '内容分区使用的背景样式；省略时沿用 `blockSection` 默认背景':
    'Section background; defaults to the `blockSection` background',
  "标题、成员名称与逻辑正文使用的文字颜色；未自定义时回退为 `'currentColor'`":
    "Text color for titles, member names, and logic; defaults to `'currentColor'`",
  代码块实体执行内容组合时接收的运行时上下文: 'Runtime context for composing entity content',
  结合当前主题与实体自定义覆盖解析出的视觉配置: 'Visual settings resolved from the active theme and entity overrides',
  '当前 Core 作用域下已经生效的规范化主题': 'Normalized theme in the current Core scope',
  '自定义代码块实体的完整定义，描述如何校验领域输入并将其内容展开到统一的 Standard Block 外壳中':
    'Custom entity definition for validating domain input and composing content inside a Standard Block shell',
  '经 `schema` 校验通过并传入 `compose` 的领域输入类型': 'Domain input validated by `schema` and passed to `compose`',
  '将校验通过的领域输入展开为根 Block 内部的子节点列表（如头部与内容分区），外层根 Block 容器由框架统一包裹':
    'Expand validated input into children such as a header and sections. The framework supplies the root Block.',
  '将校验通过的领域输入展开为根 Block 内部的子节点列表（或附带槽位传递映射的组合结果），外层根 Block 容器由框架统一包裹':
    'Expand validated input into root Block children (or a compose result carrying slot transfers). The framework supplies the root Block.',
  '代码块实体内容组合结果：可直接返回子节点列表，或在透传嵌入式子绘图时一并返回槽位传递映射':
    'Code block compose result: return children directly, or return children alongside slot transfers for embedded drawings',
  '挂载到根 Block `children` 下的子节点列表': 'Child list mounted under the root Block `children`',
  '源 IR 中的嵌入式子绘图到根 Block 内部子节点的槽位传递映射':
    'Slot transfer mappings from embedded drawings in source IR to internal children of the root Block',
  自定义代码块实体的公开命名空间: 'Public namespace of the custom entity',
  '基于当前生效的 Core 主题覆盖默认视觉配置；省略的字段自动继承框架默认值':
    'Override visual settings for the active Core theme. Omitted settings inherit the defaults.',
  '用于校验该实体完整输入的严格 Zod schema，应包含公共块外框字段与领域专有字段':
    'Strict Zod schema for the full input, including shared shell and domain fields',
  命名空间内用于区分该代码块的实体类型标识: 'Block entity type within the namespace',
  '声明并冻结自定义代码块实体定义，供后续通过 `createCodeBlockProviderContribution` 注册为编译能力':
    'Define and freeze a custom entity for registration via `createCodeBlockProviderContribution`',
  '实体校验通过后的完整输入类型，须包含公共块外框字段以及固定的 `namespace` 与 `type`':
    'Validated entity input including the shared shell and fixed `namespace` and `type`',
  '自定义代码块的标识、校验 schema、可选视觉角色解析与内容组合定义':
    'Identity, schema, optional visual role resolver, and content composition for the custom block',
  '经 `Object.freeze` 冻结后的同一定义对象；重复传入同一实例可在多个贡献中保持 provider 身份一致':
    'The same definition frozen by `Object.freeze`. Reuse the instance to preserve provider identity across contributions.',
  '为自定义代码块实体创建包含完整下层依赖的 Core 能力贡献':
    'Create a Core contribution with all dependencies for a custom code entity',
  '返回的贡献中会一并声明该实体根组件以及其依赖的 Block 部件、表面、弹性布局、网格布局和路径裁剪提供者，\n供宿主装配管线按需注册并检测注册冲突':
    'Includes the entity root, Block parts, Surface, Flex and Grid layouts, and path clipping providers. The host registers them on demand and detects conflicts.',
  代码块定义接受的领域输入类型: 'Domain input accepted by the definition',
  '通过 `defineCodeBlock` 创建的代码块定义；重复传入同一对象实例可保持 provider 身份一致':
    'Definition created by `defineCodeBlock`. Reuse the same instance to preserve provider identity.',
  '可直接注册到 Core 编译器的能力贡献对象': 'Contribution ready for registration with the Core compiler',
  '具体对象结构块 Schema，用于展示实例属性、当前值以及可选方法与泛型参数':
    'Object schema for properties, current values, and optional methods and generics',
  '类型声明结构块 Schema，支持通过 `definition` 展示类型表达式，或通过 `attributes`/`methods` 展示结构成员，两种形态互斥':
    'Type schema: specify either a `definition` expression or structural `attributes` and `methods`, not both',
  '类定义结构块 Schema，支持实例与静态成员、访问修饰符、泛型参数及构造函数重载':
    'Class schema for instance and static members, access modifiers, generics, and constructor overloads',
  '类实例结构块 Schema，用于展示运行时属性值、所属类名、构造调用及成员方法':
    'Instance schema for runtime values, class name, constructor calls, and methods',
  '函数结构块 Schema，用于展示泛型参数、形参列表、返回值与支持文本、字段或嵌套绘图的逻辑区':
    'Function schema for generics, parameters, return values, and logic with text, fields, or drawings',
  '独立逻辑结构块 Schema，用于展示规则、阶段或状态流转，内容支持纯文本、结构化字段、嵌入式绘图或分组子区':
    'Standalone logic schema for rules, stages, or state transitions with text, fields, embedded drawings, or grouped sections',
  '分发包结构块 Schema，用于展示上游依赖、子路径入口、内部子模块与包级公开导出':
    'Package schema for dependencies, subpath entries, internal modules, and package exports',
  '模块结构块 Schema，用于展示外部导入、子模块、公开导出与内部实现成员':
    'Module schema for imports, submodules, public exports, and internal members',
  '内置代码实体结构块家族的 Core 能力贡献': 'Core contribution for built-in code entities',
  '打包全部 8 种内置代码实体（对象、类型、类、实例、函数、逻辑、包、模块）的复合组件提供者，\n以及它们依赖的 Block 部件、网格布局、弹性布局、表面与路径裁剪提供者':
    'Includes all eight entity providers (object, type, class, instance, function, logic, package, and module) plus Block parts, Grid and Flex layouts, Surface, and path clipping.',
  "创建具体对象结构块（`objectBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'objectBlock'`":
    "Create a `objectBlock` IR node with `namespace: 'standard'` and `type: 'objectBlock'` supplied automatically",
  '对象结构块的名称、属性、方法及分区外观配置': 'The object name, properties, methods, and section appearance',
  '完整的 `objectBlock` IR 节点': 'Complete `objectBlock` IR node',
  "创建类型声明结构块（`typeBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'typeBlock'`":
    "Create a `typeBlock` IR node with `namespace: 'standard'` and `type: 'typeBlock'` supplied automatically",
  '类型结构块的名称、表达式定义或结构成员及分区外观配置':
    'The type name, type expression or structural members, and section appearance',
  '完整的 `typeBlock` IR 节点': 'Complete `typeBlock` IR node',
  "创建类定义结构块（`classBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'classBlock'`":
    "Create a `classBlock` IR node with `namespace: 'standard'` and `type: 'classBlock'` supplied automatically",
  '类结构块的名称、实例与静态成员、构造函数及分区外观配置':
    'The class name, instance and static members, constructors, and section appearance',
  '完整的 `classBlock` IR 节点': 'Complete `classBlock` IR node',
  "创建类实例结构块（`instanceBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'instanceBlock'`":
    "Create a `instanceBlock` IR node with `namespace: 'standard'` and `type: 'instanceBlock'` supplied automatically",
  '实例结构块的名称、所属类名、状态属性、构造信息及分区外观配置':
    'The instance name, class, state, constructor details, and section appearance',
  '完整的 `instanceBlock` IR 节点': 'Complete `instanceBlock` IR node',
  "创建函数结构块（`functionBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'functionBlock'`":
    "Create a `functionBlock` IR node with `namespace: 'standard'` and `type: 'functionBlock'` supplied automatically",
  '函数结构块的名称、泛型、形参、逻辑区、返回值及分区外观配置':
    'The function name, generics, parameters, body, return values, and section appearance',
  '完整的 `functionBlock` IR 节点': 'Complete `functionBlock` IR node',
  "创建独立逻辑结构块（`logicBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'logicBlock'`":
    "Create a `logicBlock` IR node with `namespace: 'standard'` and `type: 'logicBlock'` supplied automatically",
  '逻辑结构块的名称、逻辑体及分区外观配置': 'The logic name, logic body, and section appearance',
  '完整的 `logicBlock` IR 节点': 'Complete `logicBlock` IR node',
  "创建分发包结构块（`packageBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'packageBlock'`":
    "Create a `packageBlock` IR node with `namespace: 'standard'` and `type: 'packageBlock'` supplied automatically",
  '包结构块的名称、依赖、入口、子模块、导出及分区外观配置':
    'The package name, dependencies, entries, submodules, exports, and section appearance',
  '完整的 `packageBlock` IR 节点': 'Complete `packageBlock` IR node',
  "创建模块结构块（`moduleBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'moduleBlock'`":
    "Create a `moduleBlock` IR node with `namespace: 'standard'` and `type: 'moduleBlock'` supplied automatically",
  '模块结构块的名称、导入、子模块、导出、内部成员及分区外观配置':
    'The module name, imports, submodules, exports, internal members, and section appearance',
  '完整的 `moduleBlock` IR 节点': 'Complete `moduleBlock` IR node',
  卡片块外壳配置: 'Card shell schema',
  卡片头部区域配置: 'Card header schema',
  卡片主体内容区配置: 'Card body schema',
  卡片底部区域配置: 'Card footer schema',
  卡片内容分区配置: 'Card section schema',
  卡片键值字段行配置: 'Key-value field row schema',
  卡片主标题文本配置: 'Card title text schema',
  卡片辅助说明文本配置: 'Card description text schema',
  'Block 结构部件联合配置': 'Union schema of all Standard Block parts',
  代码块实体共用基础字段: 'Shared shell and metadata fields for code block entities',
  可调用成员单个参数声明: 'Descriptive parameter declaration for a callable member',
  可调用成员签名声明: 'Descriptive signature for a callable member',
  属性成员声明配置: 'Property member declaration schema',
  描述性逻辑区域配置: 'Descriptive logic region schema',
  方法成员声明配置: 'Method member declaration schema',
  对象结构块配置: 'Object block schema',
  类型声明结构块配置: 'Type declaration block schema',
  类定义结构块配置: 'Class definition block schema',
  类实例结构块配置: 'Class instance block schema',
  函数结构块配置: 'Function block schema',
  独立逻辑结构块配置: 'Standalone logic block schema',
  分发包结构块配置: 'Distribution package block schema',
  模块结构块配置: 'Module block schema',
};

/** 缺少新增中文说明的翻译时阻止生成 */
export const translateBlockApiReference = (source: string): string => {
  const normalized = source.replace(/\r/g, '');
  const translated = translations[normalized];
  if (translated !== undefined) return translated;
  if (!/[\u3400-\u9fff]/u.test(normalized)) return normalized;

  throw new Error(`Missing Block API translation: ${normalized}`);
};
