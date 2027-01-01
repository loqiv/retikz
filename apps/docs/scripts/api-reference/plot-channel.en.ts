/** 已审阅的通道公开契约英文说明 */
const translations: Partial<Record<string, string>> = {
  该位置通道明确接受的数学映射及消费策略:
    'Mathematical mappings and consumption policies explicitly accepted by this position channel',
  '解析数学映射；通道负责默认配置、输出校验和展示语义':
    'Resolves the mathematical mapping; the channel owns defaults, output validation, and presentation semantics',
  '图元实际使用的数学映射，图例按通道解释而不重建算法':
    'Mathematical mapping used by marks; legends interpret it through the channel without rebuilding the algorithm',
  附属标签的字段外观通道: 'Field-driven visual channel for an attached label',
  按原始标签索引投递的字段样式: 'Field styles delivered by the original label index',
  '标签几何宿主，沿用 Core 的两个标签消费面': 'Label geometry host using the two Core label surfaces',
  '标签通道共用的 Core 投递目标': 'Core delivery target shared by label channels',
  '标签字段通道定义，内置与自定义共用注册、解析和投递入口':
    'Label field channel definition with shared registration, resolution and delivery for built-ins and extensions',
  允许消费本通道的标签宿主: 'Label hosts allowed to consume this channel',
  根据字段绑定与宿主解析逐行值: 'Resolves row values from a field binding and host',
  '将确定值写入 Core 标签': 'Writes a resolved value to a Core label',
  '定义标签通道，不创建独立 registry': 'Defines a label channel using the shared registry',
  保留声明索引的标签样式投递: 'Label style delivery retaining its declaration index',
  原始标签索引: 'Original label index',
  已绑定宿主与诊断上下文的逐行投递: 'Row delivery bound to its host and diagnostic context',
  '附属标签的 Core 宿主；有标签编码时必须声明': 'Core host of attached labels; required for label style encodings',

  '无有效字段编码时使用的固定 paint 属性': 'Fixed paint property used when no effective field encoding exists',
  'resolveLabel 最高优先；有字段编码时读取字段，否则使用固定内容':
    'resolveLabel takes precedence; reads the encoded field when present, otherwise uses fixed content',
  固定文本内容: 'Fixed text content',
  '可选的字段编码；无效值不回退到固定内容': 'Optional field encoding; invalid values do not fall back to fixed content',
  字段值的显示格式: 'Display format for field values',
  '获取字段绑定的字段路径，不解释固定属性': 'Reads the field path of a binding without interpreting fixed properties',
  获取字段绑定显式指定的比例尺名称: 'Reads the scale name explicitly specified by a field binding',
  '读取内置视觉目标的编码，透明度因子使用其声明成员':
    'Reads a visual target encoding, using the declared member for each opacity factor',
  '加入编码引用的字段路径，固定属性不经过字段收集器':
    'Adds the field path referenced by an encoding; fixed properties do not enter field collection',
  字段解析器产出的视觉值类型: 'Visual value type produced by the field resolver',
  '字段编码；省略时不产生解析结果': 'Field encoding; omitted to produce no resolution',
  字段类型限制与值解析策略: 'Field type constraints and value parsing policy',
  '逐行解析器与字段元数据；未绑定时返回 undefined': 'Row resolver and field metadata; undefined when unbound',
  'registry / options 注入用的通用宽类型': 'Wide type for injecting definitions through a registry or options',
  通道注册键: 'Channel registration key',
  '通道类型：position / mark / scope / node / path': 'Channel kind: position / mark / scope / node / path',
  '从 mark 上读取该位置角色的 channel 绑定': 'Reads the channel binding for this position role from a mark',
  '坐标系 role 名': 'Coordinate role name',
  在通道注册表中唯一的名称: 'Unique name in the channel registry',
  '决定通道由 mark 消费还是交付给 Node、Scope 或 Path':
    'Determines whether the channel is consumed by a mark or delivered to a Node, Scope, or Path',
  '结合数据上下文与图元绑定解析通道；无绑定时可返回 undefined':
    'Resolves the channel from the data context and mark binding; may return undefined when unbound',
  '把已解析的视觉值写入对应 Core 宿主的已有属性':
    'Writes the resolved visual value to existing properties of the corresponding Core host',
  该通道用于图例展示的视觉形式: 'Visual representation used by this channel in a legend',
  视觉值的输出种类与数值范围或符号候选: 'Output kind and numeric range or symbol candidates for visual values',
  '通道 definition 的公共基座': 'Shared base for channel definitions',
  决定通道消费方式的类型判别值: 'Kind discriminator that determines how the channel is consumed',
  '内置 paint 通道 definition 的按名称索引类型': 'Name-indexed built-in paint channel definitions',
  '供 mark 消费的主颜色通道': 'Primary color channel consumed by marks',
  '供 mark 消费的填充通道': 'Fill channel consumed by marks',
  '供 mark 消费的描边通道': 'Stroke channel consumed by marks',
  '内置 position channel definition 的扩展形态': 'Extended form of a built-in position channel definition',
  '创建用于读取 mark 位置绑定的函数': "Creates a function that reads a mark's position binding",
  '创建内置文本通道时可注入的运行时 label resolver':
    'Runtime label resolvers that can be injected when creating built-in text channels',
  '按 mark id 索引的运行时标签回调': 'Runtime label callbacks indexed by mark id',
  '内置文本通道 definition 的按名称索引类型': 'Name-indexed built-in text channel definitions',
  '把数据值解析为 mark 标签内容的通道': 'Channel that resolves data values into mark label content',
  当前待解析的图元: 'Mark currently being resolved',
  '通道绑定；未绑定时返回 undefined': 'Channel binding, or undefined when unbound',
  '通道定义：所有通道类型共用的 registry 元素': 'Channel definition: a registry element shared by all channel kinds',
  '通道解析、传递或整层共享的视觉值类型': 'Visual value type resolved, delivered, or shared across a layer',
  '结合数据上下文与图元绑定，返回逐行解析器及可选图例描述；无绑定时返回 undefined':
    'Combines the data context and mark binding to return a row resolver and optional legend descriptor; returns undefined when unbound',
  '把解析值落到 core IRScope 的既有属性或 every-X 默认':
    'Writes the resolved value to existing core IRScope properties or every-X defaults',
  'legend 形态；无 legend 的通道省略': 'Legend representation; omitted for channels without a legend',
  '输出空间 + 默认范围 / 调色板': 'Output space and default range or palette',
  '结合数据上下文与图元绑定，返回整层共享值及可选图例描述；无绑定时返回 undefined':
    'Combines the data context and mark binding to return a layer-wide value and optional legend descriptor; returns undefined when unbound',
  '把逐行解析值落到 core IRNode 的既有属性': 'Writes each resolved row value to existing core IRNode properties',
  '不写 position / 几何；新渲染能力应先下沉到 core':
    'Does not write position or geometry; new rendering capabilities belong in core first',
  'legend 形态（size→梯度气泡 / opacity→ramp / shape→symbol）；无 legend 的通道省略':
    'Legend representation: size uses graduated bubbles, opacity a ramp, and shape symbols; omitted for channels without a legend',
  '把逐行解析值落到 core IRPath 的既有属性': 'Writes each resolved row value to existing core IRPath properties',
  'legend 形态（opacity→ramp / strokeWidth→size）；无 legend 的通道省略':
    'Legend representation: opacity uses a ramp and strokeWidth size; omitted for channels without a legend',
  '通道解析上下文：当前 Plot、有效数据行与完整字段模型':
    'Channel resolution context: the current Plot, effective rows, and complete field model',
  '当前数据的完整字段模型；未定类型字段仍保留':
    'Complete field model for the current data, including fields without a resolved type',
  '当前通道所属的完整 Plot 源描述': 'Complete Plot source description that owns this channel',
  当前主题提供的分类与连续颜色上下文: 'Categorical and continuous color context provided by the current theme',
  '按 IR data.model 的 order 计算分类 domain；由 resolve 层注入':
    'Computes the categorical domain using IR data.model order; injected by the resolve layer',
  '解析 channel scale；由 resolve 层注入，provider 不直接依赖 scale resolver':
    'Resolves a channel scale; injected by the resolve layer so providers do not depend directly on the scale resolver',
  按注册名称取得从归一化位置到颜色的插值函数:
    'Looks up a registered interpolation function from normalized positions to colors',
  当前解析作用域内的有效数据行: 'Effective rows in the current resolution scope',
  通道的输出空间: 'Channel output space',
  '用判别 union 描述 range / palette，避免 number 通道配 symbol 调色板这类非法组合':
    'A discriminated union for ranges and palettes that prevents invalid combinations such as a symbol palette on a numeric channel',
  '区分颜色、数值、符号及其他 JSON 视觉值': 'Distinguishes colors, numbers, symbols, and other JSON visual values',
  是否把连续映射结果限制在输出区间内: 'Whether continuous mapping results are clamped to the output interval',
  数值通道缺省的输出区间: 'Default output interval for a numeric channel',
  符号通道可选用的形状序列: 'Shape sequence available to a symbol channel',
  '通道解析可见的 palette 默认值；由 IRPlot.defaultPlot 在 lowering 前解析':
    'Palette defaults visible to channel resolution, resolved from IRPlot.defaultPlot before lowering',
  '分类 scale 默认颜色': 'Default colors for categorical scales',
  '发散色阶默认 scheme': 'Default scheme for diverging color scales',
  '连续单向色阶默认 scheme': 'Default scheme for sequential color scales',
  '无 color 编码的 mark / series 默认颜色': 'Default mark or series color when no color encoding is present',
  '分类 shape 通道默认形状': 'Default shapes for categorical shape channels',
  '包含 definition 顺序视图的通道 registry': 'Channel registry with an ordered view of all definitions',
  当前注册表持有的完整通道定义列表: 'Complete list of definitions held by the current registry',
  '解析通道 registry 时可传入的自定义 definition 与文本选项':
    'Custom definitions and text options accepted when resolving a channel registry',
  加入当前注册表的自定义通道定义: 'Custom channel definitions added to the current registry',
  '按 mark id 注入内置标签通道的运行时回调': 'Runtime callbacks injected into the built-in label channel by mark id',
  '单通道解析结果：逐行通道值函数 + 供 legend 的可复用 descriptor':
    'Single-channel resolution: a row value function and reusable legend descriptor',
  'scale descriptor；常量 value 编码通常不入 legend':
    'Scale descriptor; constant value encodings usually do not appear in legends',
  逐行通道值解析器: 'Row-wise channel value resolver',
  通道解析器的输出值: 'Output value of a channel resolver',
  '通道 definition 只产运行时值，不进入 IRPlot / core IR；对象值若需要支持，必须先明确 JSON 契约与落点':
    'Channel definitions produce runtime values only, outside IRPlot and core IR; object values require an explicit JSON contract and delivery target',
  当前图元使用的数据行: 'Data row used by the current mark',
  '该行的视觉值；undefined 表示该行不应用此通道': 'Visual value for this row; undefined skips this channel for the row',
  '颜色通道 definition 的名称、取值与图例配置':
    'Name, binding reader, and legend configuration for a color channel definition',
  创建的颜色类通道名称: 'Name of the color channel to create',
  '是否允许常量分支使用颜色以外的 paint 输入': 'Whether constant branches may accept paint inputs other than colors',
  '从 mark 中读取该通道的绑定': "Reads this channel's binding from a mark",
  'addChannel 接受的通道形态：普通 channel 或 mark 样式字段 / 常量引用':
    'Channel forms accepted by addChannel: a regular channel or a mark style field or constant reference',
  区分数据字段引用与不依赖数据的常量: 'Distinguishes a data field reference from a data-independent constant',
  '字段名称或常量值，由 kind 决定解释方式': 'Field name or constant value, interpreted according to kind',
  '字段收集器：把 mark / transform 声明中引用外部数据源的字段加入集合':
    'Collects fields referenced from external data sources by mark or transform declarations',
  '加入普通 channel 或 mark 样式字段引用；常量值不引用数据源':
    'Adds a regular channel or mark style field reference; constants do not reference data sources',
  '加入一个字段名；undefined 表示该位置没有字段引用':
    'Adds a field name; undefined means there is no field reference at this position',
  '一次加入多个字段名；undefined 会被跳过': 'Adds multiple field names, skipping undefined entries',
  'Mark 通道定义：解析成 MarkChannels.values/defaults，供 mark definition 消费':
    'Mark channel definition: resolves into MarkChannels.values/defaults for consumption by a mark definition',
  'Mark 通道解析结果：塞入 MarkChannels.values，由 mark definition 自行消费':
    'Mark channel resolution: stored in MarkChannels.values for the mark definition to consume',
  '默认值，供 mark 在无字段编码时上提到 nodeDefault / pathDefault':
    'Default value that a mark may promote to nodeDefault or pathDefault when no field encoding is present',
  '可选 legend descriptor': 'Optional legend descriptor',
  '一个 mark 下沉时消费的通道集合': 'Channels consumed while lowering a mark',
  '`values` 存放按名字索引的求值器（如 color / label 这种 mark 需要特殊消费的通道）；\n  `defaults` 存放同名默认值；`scopeDeliveries` / `nodeDeliveries` / `pathDeliveries`\n  存放直接落到 core IRScope / IRNode / IRPath 的通道交付项':
    '`values` holds named evaluators for channels such as color and label that require mark-specific consumption. `defaults` holds defaults under the same names. `scopeDeliveries`, `nodeDeliveries`, and `pathDeliveries` hold deliveries to core IRScope, IRNode, and IRPath.',
  '未应用逐行编码时由 mark 消费的通道默认值':
    'Channel defaults consumed by a mark when no row-wise encoding is applied',
  与实际通道映射同源的图例尺度描述: 'Legend scale descriptors derived from the same mapping as the rendered channel',
  '应用于各 Node 图元的逐行通道交付项': 'Row-wise channel deliveries applied to Node primitives',
  '应用于各 Path 图元的逐行通道交付项': 'Row-wise channel deliveries applied to Path primitives',
  '应用于整层 Scope 的共享通道交付项': 'Shared channel deliveries applied to the layer Scope',
  按通道名称索引的逐行视觉值解析函数: 'Row-wise visual value resolvers indexed by channel name',
  'mark 样式值解析出的逐行 resolver 与字段元数据': 'Row resolver and field metadata resolved from a mark style value',
  '逐行解析后交给 mark 的视觉值类型': 'Visual value type delivered to a mark after row resolution',
  '绑定的数据字段名；常量值没有字段名': 'Bound data field name; constants have no field name',
  '绑定字段的解析类型；常量值或未知字段类型时省略':
    'Resolved type of the bound field; omitted for constants or unknown field types',
  '创建 mark 样式值 resolver 时的字段类型与常量处理策略':
    'Field type and constant handling policy for a mark style value resolver',
  原始字段解析成功时返回的视觉值类型: 'Visual value type returned after successfully parsing a raw field',
  '用于错误信息的属性 / 通道名': 'Property or channel name used in errors',
  '常量变体是否也产出 resolver；需要把常量收敛进默认属性时可显式跳过':
    'Whether constant variants also produce a resolver; explicitly skip them when promoting constants to default properties',
  '字段变体允许的字段类型；省略表示不做类型限制':
    'Allowed field types for field variants; omitted to allow any field type',
  '把数据行中的原始字段值转换为属性值；返回 undefined 表示该行跳过该属性':
    'Converts a raw row field into a property value; undefined skips the property for that row',
  'Node 通道定义（运行时对象，不进 IR）': 'Node channel definition: a runtime object outside IR',
  '解析通道值后直接落到 core IRNode 既有属性。`size`、`shape`、`opacity` 这类点图元属性属于这一类':
    'Resolves channel values directly into existing core IRNode properties, including point properties such as `size`, `shape`, and `opacity`',
  'Node 通道 definition 使用的窄运行时上下文': 'Narrow runtime context used by a Node channel definition',
  '单个 Node 通道的逐行交付项：从 row 取值，再把值落到 core IRNode':
    'Row-wise delivery for a Node channel: reads a row value and writes it to core IRNode',
  '通道名（诊断 / 调试用；不参与 IR）': 'Channel name for diagnostics and debugging, outside IR',
  '把解析值落到 core IRNode 的既有属性': 'Writes the resolved value to existing core IRNode properties',
  '逐行通道值解析器；undefined = 该行不应用、node 用默认':
    'Row-wise value resolver; undefined skips the channel so the node uses its default',
  '正在下沉的 mark': 'Mark being lowered',
  当前数据行: 'Current data row',
  'Path 通道定义（运行时对象，不进 IR）': 'Path channel definition: a runtime object outside IR',
  '用于一一落到 core IRPath 既有标量属性的通道，例如 strokeWidth / opacity 这类路径级属性。\n  `color` 这种不同 mark 会映射到 node fill、path stroke 或 path fill 的通道应保持为 MarkChannelDefinition':
    'Channels mapped directly to existing scalar core IRPath properties, such as strokeWidth and opacity. Channels such as `color`, whose target varies between node fill, path stroke, and path fill, remain MarkChannelDefinition.',
  'Path 通道 definition 使用的窄运行时上下文': 'Narrow runtime context used by a Path channel definition',
  '单个 Path 通道的逐行交付项：从 row 取值，再把值落到 core IRPath':
    'Row-wise delivery for a Path channel: reads a row value and writes it to core IRPath',
  '把解析值落到 core IRPath 的既有属性': 'Writes the resolved value to existing core IRPath properties',
  '逐行通道值解析器；undefined = 该行不应用、path 用默认':
    'Row-wise value resolver; undefined skips the channel so the path uses its default',
  'Path 通道交付上下文：definition 可据 mark / row / path 形态决定是否落值':
    'Path delivery context; a definition can use the mark, row, or path form to decide whether to apply a value',
  '当前数据行；series / 聚合 path 暂以代表行传入':
    'Current data row; series and aggregate paths currently pass a representative row',
  'plot 通道可下沉到 core 的颜色或 paint 值': 'Color or paint value that a Plot channel can lower to core',
  '位置通道定义：角色由 CoordinateDefinition.roles 提供，本 definition 只承接统一命名和绑定读取':
    'Position channel definition: CoordinateDefinition.roles supplies the roles; this definition provides shared naming and binding access',
  该行的标签文本: 'Label text for this row',
  '通道 scale 描述符：legend 据此画 swatch / ramp / 分箱 / 梯度符号':
    'Channel scale descriptor used by legends to render swatches, ramps, bins, or graduated symbols',
  'lowering 内部类型，不进 IR。resolver 与 legend 共读同一 descriptor，保证图例与实绘同源':
    'Internal lowering type, outside IR. Resolvers and legends share the same descriptor to keep legends consistent with rendering.',
  '描述的非位置通道（color / size / opacity / shape / 自定义通道）':
    'Non-position channel described: color, size, opacity, shape, or a custom channel',
  'color scale 的 legend 解析结果；仅 color-like mark 通道需要':
    'Resolved color-scale legend; required only by color-like mark channels',
  '未绑定分类颜色时，mark 使用的有效默认颜色':
    'Effective default color used by a mark without a categorical color binding',
  '域：连续 = [min, max]、分类 = 类别序、离散化 = 边界 / 类别':
    'Domain: [min, max] for continuous data, ordered categories for categorical data, or boundaries and categories for discretization',
  '绑定字段名；常量通道无字段': 'Bound field name; constant channels have no field',
  '绑定字段类型；常量 / 类型未知时省略': 'Bound field type; omitted for constants or unknown types',
  '值域：色串 / 半径 / 不透明度 / shape 名': 'Output range: color strings, radii, opacity values, or shape names',
  '绑定 scale 名；legend.scale 据此在同通道多 scale 时消歧':
    'Bound scale name; legend.scale uses it to distinguish multiple scales for the same channel',
  '绑定 scale 的 type 串': 'Type string of the bound scale',
  'Scope 通道定义（运行时对象，不进 IR）': 'Scope channel definition: a runtime object outside IR',
  '用于一一落到 core IRScope 既有属性，或写入 `nodeDefault` / `pathDefault` / `labelDefault` / `arrowDefault`。\n  它表达“这一层共享默认值”；逐 datum 的属性应使用 NodeChannelDefinition / PathChannelDefinition':
    'Maps directly to existing core IRScope properties or `nodeDefault`, `pathDefault`, `labelDefault`, and `arrowDefault`. It represents shared layer defaults; per-datum properties use NodeChannelDefinition or PathChannelDefinition.',
  'Scope 通道 definition 使用的窄运行时上下文': 'Narrow runtime context used by a Scope channel definition',
  '单个 Scope 通道的交付项：把解析值落到 core IRScope':
    'Delivery for a Scope channel: writes the resolved value to core IRScope',
  '把解析值落到 core IRScope 的级联属性或 every-X 默认':
    'Writes the resolved value to cascading core IRScope properties or every-X defaults',
  已解析的整层通道值: 'Resolved layer-wide channel value',
  'Scope 通道交付上下文：definition 可据 mark / layer rows 决定如何设置整层默认值':
    'Scope delivery context; a definition can use the mark and layer rows to set shared defaults',
  '当前 mark 使用的数据行': 'Rows used by the current mark',
  'Scope 通道解析结果：整层共享值 + 可选 legend descriptor':
    'Scope channel resolution: a layer-wide value and optional legend descriptor',
  整层共享的通道值: 'Channel value shared by the whole layer',
  '保留的内置通道名集：扩展通道的 `channel` 不得撞这些':
    'Reserved built-in channel names; extension `channel` names must not conflict with these',
  '含内置 mark / scope / node / path channel + 位置通道 x/y/z；同名内置通道可按 kind 注册多个 definition':
    'Includes built-in mark, scope, node, and path channels plus x/y/z position channels; built-in names may have multiple definitions with different kinds',
  '内置 Node 通道定义：scale 管数学、node channel 管输出空间 + 默认范围 + legend 形态':
    'Built-in Node channel definitions: scales own the math; node channels own output space, default ranges, and legend representation',
  '内置和自定义通道在 lowering 前合并进同一个 registry；差别只在 definition 来源':
    'Built-in and custom channels are merged into one registry before lowering; only their definition sources differ',
  '允许直接交付到 core Path 的内置通道名集合': 'Names of built-in channels that can be delivered directly to core Path',
  '允许直接交付到 core Scope 的内置通道名集合':
    'Names of built-in channels that can be delivered directly to core Scope',
  '通道 definition 类型': 'Channel definition kind',
  '按最终消费面分类：position 由坐标系 role 消费，mark 由 mark lowering 按图元语义消费，\n  scope / node / path 直接落到 core IRScope / IRNode / IRPath':
    'Classifies channels by their consumer: coordinate roles consume position channels, mark lowering consumes mark channels, and scope, node, and path channels write directly to core IRScope, IRNode, and IRPath.',
  '汇集向 Core 节点、路径与作用域交付属性的内置通道定义':
    'Built-in channel definitions that deliver properties to Core nodes, paths, and scopes',
  '内置 Node 通道 definition 集合': 'Collection of built-in Node channel definitions',
  'opacity 通道连续映射的最小不透明度（range 下界，避免最小值全透明不可见）；契约常量，测试 import 断言':
    'Minimum opacity for continuous channel mapping; the lower range bound keeps the minimum value visible. A contract constant imported by tests.',
  '内置 Path 通道 definition 集合': 'Collection of built-in Path channel definitions',
  '内置 Scope 通道 definition 集合': 'Collection of built-in Scope channel definitions',
  'size 通道自动半径映射的默认最大值': 'Default maximum radius for automatic size mapping',
  'size 通道最小 / 最大半径（px，user units；对齐散点默认直径 10 量级）；core 换算细节，不外泄 IR':
    'Minimum and maximum size-channel radii in user units (px), aligned with a default scatter diameter around 10; core conversion details stay outside IR',
  数值描边宽度通道的默认最大输出值: 'Default maximum output for numeric stroke width channels',
  'strokeWidth 通道连续映射的最小 / 最大描边宽度（user units）；避免最小值落成不可见边框':
    'Minimum and maximum stroke widths for continuous strokeWidth mapping in user units, keeping the minimum border visible',
  '取通道值：value 常量优先，否则 field 路径解析':
    'Reads a channel value: a value constant takes precedence; otherwise resolves the field path',
  '字段或常量绑定；省略表示未绑定': 'Field or constant binding; omitted when unbound',
  '常量或字段值；绑定或字段缺失时返回 undefined':
    'Constant or field value; undefined when the binding or field is missing',
  '创建内置 paint channel definitions': 'Creates built-in paint channel definitions',
  '新建的 color、fill、stroke 通道定义集合': 'New collection of color, fill, and stroke channel definitions',
  '创建内置 text channel definitions': 'Creates built-in text channel definitions',
  '按图元标识注入标签回调；省略时只读取声明的标签绑定':
    'Label callbacks injected by mark id; omitted to read only declared label bindings',
  '包含 label 通道的新定义集合': 'New definition collection containing the label channel',
  '创建 plot 字段收集器，支持 channel 结构并把所有写入落到传入 Set':
    'Creates a Plot field collector that accepts channel structures and writes into the supplied Set',
  '接收字段名的可变集合；收集操作直接写入此集合':
    'Mutable set that receives field names directly from collection operations',
  '共享传入集合的字段收集器，常量绑定不会加入字段':
    'Field collector sharing the supplied set; constant bindings add no fields',
  '把坐标系 roles 包成 position channel definitions，供校验、域收集和 scale 推导共用同一读取入口':
    'Wraps coordinate roles as position channel definitions so validation, domain collection, and scale inference share one binding reader',
  '坐标系声明的位置角色；同名角色在索引中保留最后一项':
    'Position roles declared by the coordinate system; the last role wins for duplicate names',
  按角色名称索引的位置通道定义: 'Position channel definitions indexed by role name',
  '定义一个通道（统一入口）；具体 kind 决定解析后进入 position / mark / scope / node / path 哪条消费路径':
    'Defines a channel through a unified entry point; kind selects the position, mark, scope, node, or path consumption route',
  原样返回的具体通道定义类型: 'Specific channel definition type returned unchanged',
  '包含种类判别、绑定读取或解析回调的通道定义':
    'Channel definition with a kind discriminator and binding reader or resolution callback',
  '原样返回传入的定义对象，不执行注册或解析':
    'Returns the supplied definition unchanged, without registering or resolving it',
  '定义一个 Node 通道（对齐 defineScale / defineCoordinate / defineDataTransform；保留 resolve / deliver 的输出强类型）':
    'Defines a Node channel, aligned with defineScale, defineCoordinate, and defineDataTransform, preserving strongly typed resolve and deliver outputs',
  '通道定义；kind 可省略，返回时固定为对应种类':
    'Channel definition; kind is optional and fixed to the corresponding kind in the result',
  '补充种类判别后的新定义对象；回调保持原引用':
    'New definition object with the kind discriminator supplied; callback references are preserved',
  '定义一个 Path 通道（对齐 defineNodeChannel；保留 resolve / deliver 的输出强类型）':
    'Defines a Path channel, aligned with defineNodeChannel, preserving strongly typed resolve and deliver outputs',
  '定义一个 Scope 通道（保留 resolve / deliver 的输出强类型）':
    'Defines a Scope channel, preserving strongly typed resolve and deliver outputs',
  'text 内容通道某行解析为标签串': 'Resolves a text content channel to a label string for one row',
  'resolveLabel 最高优先；其次 field 解析值；再次 value 常量':
    'resolveLabel takes precedence, followed by the resolved field value, then the value constant',
  字段或常量文本内容及可选展示格式: 'Field or constant text content with an optional display format',
  '字段类型；temporal 使用 UTC 时间格式，其余使用数值格式':
    'Field type; temporal fields use UTC date formatting, others use numeric formatting',
  '优先于声明内容的运行时标签回调；省略时读取 text':
    'Runtime label callback taking precedence over declared content; omitted to read text',
  '格式化文本或常量内容；字段为空或没有内容时返回 undefined':
    'Formatted text or constant content; undefined for an empty field or absent content',
  '创建 color-like mark 通道（color / fill / stroke）': 'Creates a color-like mark channel: color, fill, or stroke',
  '常量 value 直返；字段值经 channel scale registry 取色。连续 / temporal 字段必须显式引用 color scale':
    'Constants are returned directly; fields obtain colors through the channel scale registry. Continuous and temporal fields must explicitly reference a color scale.',
  '通道名称、绑定读取函数与常量 paint 策略': 'Channel name, binding reader, and constant paint policy',
  '使用颜色比例尺解析字段的 mark 通道定义；创建时不解析数据':
    'Mark channel definition that resolves fields through color scales; creation does not resolve data',
  '把 schema 定义的 mark 样式值解析为「行 → 属性值」函数，供内置图元复用':
    'Resolves a schema-defined mark style value into a row-to-property function shared by built-in marks',
  常量或字段解析器产出的视觉值类型: 'Visual value type produced by a constant or field resolver',
  '字段或常量样式值；省略时不产生解析结果': 'Field or constant style value; omitted to produce no resolution',
  当前数据的完整字段模型: 'Complete field model for the current data',
  '字段类型限制、值解析与常量处理策略': 'Field type constraints, value parsing, and constant handling policy',
  '逐行解析器与字段元数据；未绑定或跳过常量时返回 undefined':
    'Row resolver and field metadata; undefined when unbound or when constants are skipped',
  '图例呈现形式（如 `size` 对应分级符号、`opacity` 对应连续色带、`shape` 对应符号）；无图例时省略':
    'Legend form, such as graduated symbols for `size`, a continuous ramp for `opacity`, or symbols for `shape`. Omit when there is no legend.',
  输出空间与默认范围或调色板: 'Output space and default range or palette',
  '图例呈现形式（如 `opacity` 对应连续色带、`strokeWidth` 对应分级符号）；无图例时省略':
    'Legend form, such as a continuous ramp for `opacity` or graduated symbols for `strokeWidth`. Omit when there is no legend.',
  通道的输出空间定义: 'Channel output space',
  '按输出值类型区分默认区间或符号调色板，避免不兼容的值域组合':
    'Selects a default range or symbol palette that matches the output value type',
  颜色输出空间: 'Color output space',
  是否将连续映射结果限制在输出区间内: 'Whether to clamp continuous mappings to the output range',
  数值输出空间: 'Numeric output space',
  符号形状输出空间: 'Symbol shape output space',
  布尔输出空间: 'Boolean output space',
  数组输出空间: 'Array output space',
  对象输出空间: 'Object output space',
  '任意 JSON 值输出空间': 'Output space for arbitrary JSON values',
  '单个 Node 通道的交付项：读取固定值或真实数据行，再把值落到 core IRNode':
    'Reads a constant or a data row and applies the resulting Node channel value to a core IRNode',
  '省略 row 时仅固定属性可产生值；返回 undefined 时不应用该通道':
    'Only fixed properties produce values when row is omitted. Returning undefined skips the channel.',
  '当前真实数据行；独立实例没有数据行': 'Current data row. Standalone instances have no data row.',
  '字段收集器：把 mark 声明中引用外部数据源的字段加入集合':
    'Collects fields that the mark references in external data sources',
  '批量加入多个字段名；其中的 `undefined` 会被自动忽略': 'Adds multiple field names and skips `undefined` entries',
  获取字段通道绑定的字段路径: 'Reads the field path from a channel binding',
  '通道绑定（字段名字符串或 `{ field, scale }` 对象）':
    'Channel binding as a field name or a `{ field, scale }` object',
  对应的数据字段路径: 'Data field path',
  获取字段通道绑定中显式指定的比例尺名称: 'Reads the explicit scale name from a field binding',
  '显式绑定的比例尺名称；使用字段名简写时返回 `undefined`':
    'Explicit scale name, or `undefined` for the field name shorthand',
  '创建颜色类图元通道定义（如 `color`、`fill`、`stroke`）': 'Creates a mark channel for `color`, `fill`, or `stroke`',
  '存在字段编码时经通道比例尺取色（连续或时间字段须显式引用颜色比例尺）；未绑定编码时回退读取固定属性':
    'Maps fields through a channel scale. Continuous and temporal fields require an explicit color scale. Without a binding, the channel reads the fixed property.',
  '通道名称、绑定读取函数与固定 paint 属性读取函数': 'Channel name, binding reader, and fixed paint property reader',
  使用颜色比例尺解析字段的图元通道定义: 'Mark channel definition that maps fields through a color scale',
  '将图元视觉通道的字段编码解析为逐行属性值函数，供内置图元与通道定义复用':
    'Creates a per-row property resolver from a visual channel field binding for built-in marks and channel definitions',
  '逐行解析器与字段元数据；未绑定时返回 `undefined`': 'Row resolver and field metadata, or `undefined` when unbound',
  '当编码绑定了比例尺，或已知字段类型与 `expectedFieldType` 不一致时抛出':
    'Throws if the binding specifies a scale or the known field type differs from `expectedFieldType`.',
  '定义通用通道，按 `kind` 决定解析后进入 position、label、mark、scope、node 或 path 消费路径':
    'Defines a channel whose `kind` selects position, label, mark, scope, node, or path handling',
  原样返回传入的通道定义对象: 'The input channel definition, unchanged',
  '定义标签字段通道，复用统一通道注册、解析与投递链路':
    'Defines a label field channel using the shared registration, resolution, and delivery process',
  '标签通道定义；`kind` 可省略，返回时固定为 `ChannelDefinitionKind.Label`':
    'Label channel definition. The optional `kind` is always `ChannelDefinitionKind.Label` in the result.',
  补充种类判别后的标签通道定义对象: 'Label channel definition with its kind set',
  '读取图元指定视觉目标的字段编码，其中透明度因子映射到 `opacity` 简写或其子成员':
    'Reads a visual target’s field encoding, mapping opacity factors to the `opacity` shorthand or its sub-members',
  '逐行通道值解析器；返回 undefined 表示该行不应用该通道':
    'Per-row channel value resolver; returns `undefined` to skip applying the channel for that row',
  '从当前数据行生成标签文本的运行时回调，不写入 IR':
    'Runtime callback that generates label text from the current data row; not serialized into IR',
  '`values` 存放按名字索引的求值器（如 color / label 这种 mark 需要特殊消费的通道）；\n`defaults` 存放同名默认值；`scopeDeliveries` / `nodeDeliveries` / `pathDeliveries`\n存放直接落到 core IRScope / IRNode / IRPath 的通道交付项':
    '`values` holds named evaluators (for channels with custom mark consumption such as color / label); `defaults` holds matching fallback defaults; `scopeDeliveries`, `nodeDeliveries`, and `pathDeliveries` hold deliveries written directly to core IRScope, IRNode, and IRPath',
  '当前图元的运行期数据异常诊断上报器（未启用对应告警类型时短路无分配）':
    'Runtime data-anomaly diagnostic reporter for the current mark (short-circuits with zero allocation when the warning kind is disabled)',
  从当前图元读取通道绑定: 'Reads the channel binding from the current mark',
  '用于一一落到 core IRScope 既有属性，或写入 `nodeDefault` / `pathDefault` / `labelDefault` / `arrowDefault`。\n它表达“这一层共享默认值”；逐 datum 的属性应使用 NodeChannelDefinition / PathChannelDefinition':
    'Maps directly to existing core IRScope properties or writes `nodeDefault` / `pathDefault` / `labelDefault` / `arrowDefault`. Expresses layer-shared defaults; use NodeChannelDefinition or PathChannelDefinition for per-datum attributes',
  '用于一一落到 core IRPath 既有标量属性的通道，例如 strokeWidth / opacity 这类路径级属性。\n`color` 这种不同 mark 会映射到 node fill、path stroke 或 path fill 的通道应保持为 MarkChannelDefinition':
    'Channel mapped directly to existing scalar core IRPath properties such as strokeWidth or opacity. Channels like `color` that map differently across marks (node fill vs path stroke/fill) should remain MarkChannelDefinition',
  '编码行值缺失或非法时回退的固定 paint 属性':
    'Static paint fallback used when an encoded row value is missing or invalid',
  可选运行期诊断上报器: 'Optional runtime diagnostic reporter',
  '解析通道 registry：内置 definition 先注册，自定义 definition 再合并':
    'Resolves a channel registry: built-in definitions are registered first, then custom definitions are merged',
  '名称索引保留首个同名内置定义；definitions 保留全部定义和注册顺序':
    'The name index keeps the first built-in definition for each name; definitions preserves all definitions in registration order',
  '自定义定义与标签回调；省略时仅注册内置定义':
    'Custom definitions and label callbacks; omitted to register only built-in definitions',
  新建的名称索引及其完整定义列表: 'New name index and its complete definition list',
  '自定义名称为空、重复或与内置保留名称冲突':
    'A custom name is empty, duplicated, or conflicts with a reserved built-in name',
  '通道类型：position / label / mark / scope / node / path':
    'Channel kind: position / label / mark / scope / node / path',
  '把解析值落到 core IRScope 的既有属性或 defaults 默认配置':
    'Writes the resolved value to an existing core IRScope property or its defaults',
  '默认值，供 mark 在无字段编码时上提到 `defaults.node` / `defaults.path`':
    'Fallback default lifted to `defaults.node` / `defaults.path` when no field encoding is present',
  '用于一一落到 core IRScope 既有属性，或写入 `defaults.style` / `defaults.node` / `defaults.path` / `defaults.label` / `defaults.arrow`。\n它表达“这一层共享默认值”；逐 datum 的属性应使用 NodeChannelDefinition / PathChannelDefinition':
    'Maps directly to existing core IRScope properties or writes `defaults.style` / `defaults.node` / `defaults.path` / `defaults.label` / `defaults.arrow`. Expresses layer-shared defaults; use NodeChannelDefinition or PathChannelDefinition for per-datum attributes',
  '把解析值落到 core IRScope 的级联属性或 defaults 默认配置':
    'Writes the resolved value to cascading core IRScope properties or defaults',
  '颜色通道 definition 的名称、绑定读取与固定回退配置':
    'Name, binding reader, and static fallback options for a color channel definition',
  '`resolveLabelText` 解析标签文本时的可选字段、格式化与运行时回调配置':
    'Optional field binding, formatting, and runtime callback options for `resolveLabelText`',
  字段值的显示格式串: 'Display format specifier for the field value',
  '可选的字段编码；缺值时不回退到固定内容':
    'Optional field binding; does not fall back to static text when the field value is missing',
  '字段类型；`temporal` 使用 UTC 时间格式，其余使用数值格式':
    'Field measurement type; `temporal` uses UTC time formatting while other types use numeric formatting',
  优先于声明内容的运行时标签回调: 'Runtime label callback taking precedence over authored text',
  绑定的数据字段名: 'Bound data field name',
  '绑定字段的解析类型；字段类型未知时省略': 'Resolved measurement type of the bound field; omitted when unknown',
  '创建 mark 字段值 resolver 时的字段类型与解析策略':
    'Field type and parsing strategy options for creating a mark field value resolver',
  '允许绑定的字段类型；省略表示不做类型限制': 'Permitted field measurement type; omitted to allow any field type',
  将内容通道或固定文本在当前行解析为标签串:
    'Resolves a content field binding or static text into a label string for the current row',
  '`options.resolveLabel` 最高优先；声明了 `options.field` 时读取字段并按格式串格式化，否则返回固定 `text`':
    '`options.resolveLabel` takes highest precedence; when `options.field` is set, reads and formats the field value; otherwise returns static `text`',
  '可选字段编码、类型、展示格式与运行时回调配置':
    'Optional field binding, field type, display format, and runtime callback options',
  '格式化文本或常量内容；字段为空或没有内容时返回 `undefined`':
    'Formatted text or static content, or `undefined` when missing or empty',
  注册表与运行时选项注入用的通用宽类型通道定义:
    'Wide channel definition type used for registry storage and runtime option injection',
  通道全局唯一注册键: 'Globally unique channel registration key',
  '按 Core IR 宿主声明的直接投递器；以 `never` 保持异构视觉值类型的安全协变存入':
    'Direct writers keyed by Core IR host; uses `never` for safe heterogeneous storage in registries',
  '图例呈现形式；无图例的通道省略': 'Legend presentation form; omitted for channels without a legend',
  输出空间与默认数值范围或符号调色板: 'Output space and default numeric range or symbol palette',
  结合数据上下文与字段绑定及目标宿主解析逐行值及可选图例描述符:
    'Resolves per-row values and an optional legend descriptor from the data context, binding, and target host',
  '结合数据上下文、字段绑定与当前目标宿主解析逐行值及可选图例描述符':
    'Resolves per-row values and an optional legend descriptor from the data context, binding, and target host',
  '视觉通道定义（运行时对象，不进 IR）': 'Visual channel definition (runtime object; never serialized into IR)',
  '内置与自定义视觉通道共用同一注册、解析和投递契约。\n省略 `deliver` 表示纯语义通道，解析结果存入 `MarkChannels.values` 由图元或坐标系按语义消费；\n声明 `deliver` 的宿主键即决定该通道可挂载的目标图元与标签宿主':
    'Built-in and custom visual channels share the same registration, resolution, and delivery contract. Omitting `deliver` defines a semantic channel consumed from `MarkChannels.values` by marks or coordinates; declaring host keys in `deliver` determines which mark and label hosts the channel accepts.',
  通道解析产出的视觉值类型: 'Visual value type produced by channel resolution',
  '按 Core IR 宿主声明的直接投递器；省略表示由图元或坐标系从 `values` 按语义消费':
    'Direct writers keyed by Core IR host; omit for semantic channels consumed from `values` by marks or coordinates',
  '结合数据上下文、字段绑定与当前目标宿主解析逐行值及可选图例描述符；无有效映射时返回 `undefined`':
    'Resolves per-row values and an optional legend descriptor from the data context, binding, and target host; returns `undefined` when no valid mapping applies',
  '视觉通道按 Core IR 宿主声明的直接投递器': 'Direct Core IR host writers declared by a visual channel',
  '将逐行解析值直接写入 Core 节点属性': 'Writes each resolved row value directly to a Core node',
  '将逐行解析值直接写入 Core 节点标签属性': 'Writes each resolved row value directly to a Core node label',
  '将逐行解析值直接写入 Core 路径属性': 'Writes each resolved row value directly to a Core path',
  '将逐行解析值直接写入 Core 路径标签属性': 'Writes each resolved row value directly to a Core path label',
  'scale descriptor；常量或无图例通道省略': 'Scale descriptor; omitted for constant or legend-less channels',
  '视觉通道解析时的消费目标：图元级语义、Core 图元宿主或 Core 标签宿主':
    'Consumption target during visual channel resolution: mark semantics, Core mark host, or Core label host',
  'Label 通道交付上下文：提供所属图元、当前行与标签索引':
    'Label channel delivery context providing the owning mark, current row, and label index',
  当前标签在声明列表中的索引: 'Index of the label in the authored label list',
  当前真实数据行: 'Current real data row',
  当前图层未绑定颜色时的默认系列色: 'Default series color for the layer when no color encoding is bound',
  '逐行通道值解析器；返回 undefined 时不覆盖静态基线属性':
    'Per-row channel value resolver; returning undefined preserves the static baseline property',
  '定义视觉通道，保留 `resolve` 与 `deliver` 的输出强类型关联':
    'Defines a visual channel while preserving strong typing between `resolve` and `deliver`',
  '包含注册键、解析函数与可选 Core 宿主投递器的视觉通道定义':
    'Visual channel definition containing a registration key, resolver, and optional Core host writers',
  原样返回传入的视觉通道定义对象: 'Returns the visual channel definition object as-is',
  颜色类通道定义的配置选项: 'Configuration options for a color-like visual channel definition',
  '可选 Core IR 宿主投递器；省略表示纯语义颜色通道':
    'Optional Core IR host writers; omit for a pure semantic color channel',
  '图例呈现形式；无图例时省略': 'Legend presentation form; omitted when no legend is shown',
  "可选输出空间声明；省略时默认为 `{ outputKind: 'color' }`":
    "Optional output space declaration; defaults to `{ outputKind: 'color' }` when omitted",
  '创建颜色类视觉通道定义（如 `color`、`fill`、`stroke`）':
    'Creates a color-like visual channel definition (such as `color`, `fill`, or `stroke`)',
  '仅解析字段编码，通过通道比例尺取色（连续或时间字段须显式引用颜色比例尺），不接管静态 `properties`':
    'Resolves field bindings through a channel color scale (continuous and temporal fields require an explicit color scale reference) without handling static `properties`',
  通道名称及可选的图例形态与宿主投递配置: 'Channel name and optional legend form and host delivery options',
  使用颜色比例尺解析字段的视觉通道定义: 'Visual channel definition that resolves fields through a color scale',
  '注册表与运行时选项注入用的通用宽类型通道定义（以 `never` 保持异构视觉值类型的安全协变存入）':
    'Wide channel definition type for registries and runtime options (using `never` for safe covariant storage of heterogeneous value types)',
  '视觉通道按 Core IR 宿主声明的直接投递器（声明 `deliver` 时至少指定一个宿主）':
    'Direct writers declared per Core IR host (at least one host is required when `deliver` is provided)',
  按原始标签索引保存的附属标签文本求值器: 'Attached label text evaluators indexed by original label position',
  '解析期确定的未编码共享静态样式默认值，供图层下沉提升至 `IRScope.defaults.style`':
    'Unencoded shared static style defaults determined during resolution and hoisted to `IRScope.defaults.style` during layer lowering',
  '点图元主文本的逐行内容求值器（含 `encodings.text`、`properties.text` 与运行时 `resolveLabel`）':
    'Per-row content evaluator for point main text (combining `encodings.text`, `properties.text`, and runtime `resolveLabel`)',
  视觉通道解析时的消费目标: 'Consumption target during visual channel resolution',
  '图元或坐标系级语义消费，不直接写入固定 Core IR 宿主':
    'Mark- or coordinate-level semantic consumption without writing directly to a fixed Core IR host',
  '直接投递到 Core 节点宿主': 'Delivered directly to a Core node host',
  '直接投递到 Core 路径宿主': 'Delivered directly to a Core path host',
  '直接投递到 Core 节点标签宿主': 'Delivered directly to a Core node label host',
  '直接投递到 Core 路径标签宿主': 'Delivered directly to a Core path label host',
  视觉通道解析时的消费目标取值: 'Value of the consumption target during visual channel resolution',
  图例呈现形态: 'Legend presentation form',
  离散色块: 'Discrete color swatches',
  连续色带: 'Continuous gradient ramp',
  梯度尺寸符号: 'Graduated size symbols',
  离散形状符号: 'Discrete shape symbols',
  图例呈现形态取值: 'Legend presentation form value',
  '当前主题解析后的完整调色板（离散颜色、连续与发散色阶方案及分类形状）':
    'Complete resolved palette from the active theme (discrete colors, sequential and diverging color schemes, and categorical shapes)',
  '经主题级联解析后的完整 Plot 调色板': 'Complete resolved Plot palette after the theme defaults cascade',
  '通道交付上下文：提供所属图元与当前数据行（节点、路径与标签宿主共用）':
    'Channel delivery context providing the owning mark and current data row (shared by node, path, and label hosts)',
  '单个通道的逐行交付项：从数据行取值并落到目标 Core IR 宿主':
    'Row-wise delivery entry for a single channel: reads a row value and writes it to a target Core IR host',
  '目标 Core IR 宿主类型（节点、路径或其附属标签）': 'Target Core IR host type (node, path, or its attached label)',
  '把解析值落到目标 Core IR 宿主的既有属性':
    'Writes the resolved value to existing properties of the target Core IR host',
  '`values` 统一存放所有已解析图元级通道的逐行求值器（含语义通道与直接投递通道）；\n`text` 与 `labelTexts` 独立保存内置文本与附属标签内容求值器，避免与自定义通道名碰撞；\n`scopeStyle` 存放解析期确定的未编码共享静态样式默认值；\n`defaultColor` 存放当前图层未绑定颜色时的默认系列色；\n`nodeDeliveries` / `pathDeliveries` / `nodeLabelDeliveries` / `pathLabelDeliveries` 存放直接落到 Core IR 宿主的逐行交付项':
    '`values` holds per-row evaluators for all resolved mark-level channels (both semantic and direct-delivery); `text` and `labelTexts` store built-in main text and attached label content evaluators separately to avoid colliding with custom channel names; `scopeStyle` holds unencoded shared static style defaults determined during resolution; `defaultColor` holds the default series color when no color encoding is bound; `nodeDeliveries`, `pathDeliveries`, `nodeLabelDeliveries`, and `pathLabelDeliveries` hold per-row writers targeting Core IR hosts',
  按原始标签索引保存的节点标签逐行通道交付项: 'Row-wise node-label channel deliveries indexed by original label index',
  按原始标签索引保存的路径标签逐行通道交付项: 'Row-wise path-label channel deliveries indexed by original label index',
  '视觉通道比例尺描述符：供图例生成与散点自动留白读取，保证与图元实绘同源':
    'Visual channel scale descriptor read by legends and scatter auto-padding to stay consistent with mark rendering',
  '颜色通道直接携带 `colorScale`；其余视觉通道携带 `scaleType`、`domain`、`range` 及可选 `mapping`':
    'Color channels carry `colorScale` directly; other visual channels carry `scaleType`, `domain`, `range`, and optional `mapping`',
  对应的视觉通道注册名: 'Registered visual channel name',
  '绑定字段的测量类型；类型未知时省略': 'Measurement type of the bound field; omitted when unknown',
  '显式绑定的比例尺名称；同通道存在多个比例尺时用于图例消歧':
    'Explicitly bound scale name used to disambiguate legends when multiple scales drive the same channel',
  颜色通道的比例尺解析结果: 'Resolved color scale for a color channel',
  绑定比例尺的类型标识: 'Type identifier of the bound scale',
  '映射定义域：连续为 `[min, max]`，分类为有序类别，分箱以 `mapping.thresholds` 为准':
    'Mapping domain: `[min, max]` for continuous scales, ordered categories for ordinal scales, or thresholds on `mapping.thresholds` for binned scales',
  '映射值域：色串、半径、不透明度或形状值': 'Mapping range: color strings, radii, opacities, or shape values',
  '通道实际使用的数学映射；连续与分箱图例据此采样而不重建算法':
    'Mathematical mapping used by the channel; continuous and binned legends sample from it directly',
  '非颜色通道不携带 `colorScale`': 'Non-color channels do not carry `colorScale`',
  '视觉通道比例尺描述符；无图例或无需向外暴露映射时省略':
    'Visual channel scale descriptor; omitted when no legend or external mapping inspection is needed',
  '当前数据行（系列或聚合路径传入其代表行）': 'Current data row (representative row for series or aggregate paths)',
  '通道名（用于诊断与调试）': 'Channel name for diagnostics and debugging',
  '绑定的比例尺名称；同通道存在多个比例尺时用于图例消歧':
    'Bound scale name used to disambiguate legends when multiple scales drive the same channel',
  '单个视觉通道的解析结果，包含逐行求值器与可选比例尺描述符':
    'Resolution result for a single visual channel, containing a per-row resolver and optional scale descriptor',
  '视觉通道解析上下文：提供当前 Plot、数据行、字段模型、比例尺解析、主题调色板与诊断能力':
    'Visual channel resolution context providing the current Plot, rows, field model, scale resolvers, theme palette, and diagnostics',
  将比例尺操作解析为通用数学映射: 'Resolves a scale operation into a general mathematical mapping',
  将颜色比例尺操作解析为颜色映射与图例描述:
    'Resolves a color scale operation into a color mapping and legend description',
  按指定的分类排序策略从字段值中推导有序分类域:
    'Derives an ordered categorical domain from field values using the specified category order mode',
  当前图元的运行期数据异常诊断上报器: 'Runtime data-anomaly diagnostic reporter for the current mark',
  '颜色通道的比例尺描述符，直接携带解析后的颜色比例尺结果':
    'Scale descriptor for a color channel carrying the resolved color scale directly',
  '通用视觉通道的比例尺描述符，携带定义域、值域与可选底层数学映射':
    'Scale descriptor for a general visual channel carrying domain, range, and optional mathematical mapping',
  '一个 mark 解析后可供位置调整、自动留白、图例与下沉共用的纯语义通道集合':
    'Pure semantic channel collection resolved for a mark and shared by position adjustments, auto-padding, legends, and lowering',
  '`values` 统一存放所有已解析图元级通道的逐行求值器（含语义通道与可投递通道）；\n`text` 与 `labelTexts` 独立保存内置文本与附属标签内容求值器，避免与自定义通道名碰撞；\n`scopeStyle` 存放解析期确定的未编码共享静态样式默认值；\n`defaultColor` 存放当前图层未绑定颜色时的默认系列色':
    '`values` holds per-row evaluators for all resolved mark-level channels (both semantic and deliverable); `text` and `labelTexts` store built-in main text and attached label content evaluators separately to avoid colliding with custom channel names; `scopeStyle` holds unencoded shared static style defaults determined during resolution; `defaultColor` holds the default series color when no color encoding is bound',
  视觉通道绑定时的消费目标: 'Consumption target during visual channel binding',
  视觉通道绑定时的消费目标取值: 'Value of the consumption target during visual channel binding',
  将逐行求值结果直接写入Core节点属性: 'Writes each evaluated row value directly to a Core node',
  '将逐行求值结果直接写入 Core 节点属性': 'Writes each evaluated row value directly to a Core node',
  '将逐行求值结果直接写入 Core 路径属性': 'Writes each evaluated row value directly to a Core path',
  '将逐行求值结果直接写入 Core 节点标签属性': 'Writes each evaluated row value directly to a Core node label',
  '将逐行求值结果直接写入 Core 路径标签属性': 'Writes each evaluated row value directly to a Core path label',
  '内置与自定义视觉通道共用同一注册、绑定和投递契约。\n省略 `deliver` 表示纯语义通道，求值器存入 `MarkChannels.values` 由图元或坐标系按语义消费；\n声明 `deliver` 的宿主键即决定该通道可挂载的目标图元与标签宿主':
    'Built-in and custom visual channels share the same registration, binding, and delivery contract. Omitting `deliver` defines a semantic channel whose evaluator is stored in `MarkChannels.values` for mark or coordinate consumption; declaring host keys in `deliver` determines which mark and label hosts the channel accepts.',
  '结合已预处理的绑定上下文产出逐行求值器与可选图例描述符；无有效映射时返回 `undefined`':
    'Produces a per-row evaluator and an optional legend descriptor from the prepared binding context; returns `undefined` when no valid mapping applies',
  '定义视觉通道，保留 `bind` 与 `deliver` 的输出强类型关联':
    'Defines a visual channel while preserving strong typing between `bind` and `deliver`',
  '包含注册键、绑定函数与可选Core宿主投递器的视觉通道定义':
    'Visual channel definition containing a registration key, bind function, and optional Core host writers',
  '包含注册键、绑定函数与可选 Core 宿主投递器的视觉通道定义':
    'Visual channel definition containing a registration key, bind function, and optional Core host writers',
  '逐行通道值求值器；返回 `undefined` 表示该行不应用该通道':
    'Per-row channel value evaluator; returns `undefined` to skip applying the channel for that row',
  '该行的视觉值；`undefined` 表示该行不应用此通道':
    'Visual value for the row; `undefined` skips applying this channel for the row',
  '通道交付上下文：提供所属图元、当前数据行与 Core 权威图形样式合并能力（节点、路径与标签宿主共用）':
    'Channel delivery context providing the owning mark, current row, and Core graphic style merging (shared by node, path, and label hosts)',
  '合并 Core 图形样式（含 `opacity` 各通道因子的权威合并语义），避免通道定义直接导入 Core 运行时':
    'Merges Core graphic styles (including authoritative `opacity` channel factor merging) so channel definitions do not import Core runtime directly',
  '单个视觉通道的绑定结果，包含逐行求值器与可选比例尺描述符':
    'Binding result for a single visual channel, containing a per-row evaluator and an optional scale descriptor',
  逐行通道值求值器: 'Per-row channel value evaluator',
  '分布省略比例尺联合中的 `name` 字段，保留各具体比例尺分支的专有配置':
    'Distributively omits `name` from the scale union while preserving each variant-specific configuration',
  数值视觉通道的默认映射和校验配置: 'Default mapping and validation options for numeric visual channels',
  '比例尺优先级：已绑定 `context.scale` > `defaultScale` > 由 `range` 合成的 `linear` 比例尺。\n`validateValue` 同时约束静态 `mapping.range`（绑定期报错）与逐行输出（行级返回 `undefined`）；\n`validateInput` 在比例尺映射前拦截非法有限原始数值（行级返回 `undefined`）':
    'Scale precedence: bound `context.scale` > `defaultScale` > synthesized `linear` scale from `range`. `validateValue` validates both static `mapping.range` (throwing at bind time) and row-level outputs (returning `undefined`); `validateInput` filters invalid finite raw inputs before mapping (returning `undefined`).',
  '默认输出区间（无显式比例尺且未指定 `defaultScale` 时自动合成 `linear`；显式比例尺未声明 `range` 时也作为兜底范围）':
    'Default output interval (synthesizes a `linear` scale when neither an explicit scale nor `defaultScale` is supplied; also acts as fallback range when an explicit scale omits `range`)',
  '未显式绑定命名比例尺时使用的默认比例尺配置；省略且提供 `range` 时默认使用 `linear`':
    'Default scale configuration used when no named scale is bound; defaults to `linear` when omitted and `range` is provided',
  '内置连续映射的默认钳位策略（按 `operation.clamp ?? options.clamp` 生效）':
    'Default clamping policy for built-in continuous mappings (applied as `operation.clamp ?? options.clamp`)',
  是否对输出取整: 'Whether to truncate mapped outputs to integers',
  '目标通道附加的原始输入有限数值约束（在比例尺映射前拦截非法原始值，如负 `size`）':
    'Additional finite raw-input constraint for the channel (rejects invalid raw values such as negative `size` before scale mapping)',
  '目标通道附加的有限数值输出约束（同时校验静态 `range` 与逐行映射输出）':
    'Additional finite output constraint for the channel (validates both static `range` and per-row mapped outputs)',
  颜色视觉通道的映射配置: 'Mapping options for paint/color visual channels',
  '连续或时间字段未显式绑定颜色比例尺时是否报错（默认为 `true`）':
    'Whether continuous or temporal fields without an explicit color scale throw an error (defaults to `true`)',
  '直接字段解析通道的校验配置（不支持绑定比例尺）':
    'Validation options for direct field-parsing channels (scale bindings are disallowed)',
  '允许绑定的字段测量类型；省略表示不做类型限制，冲突时在绑定期报错':
    'Permitted field measurement type; omit to allow any type, throws at bind time on mismatch',
  '将数据行中的原始字段值转换为目标视觉值；返回 `undefined` 表示该行跳过并触发行级诊断':
    'Parses a raw row field value into the target visual value; returning `undefined` skips the row and triggers row-level diagnostics',
  通用属性比例尺映射配置: 'General attribute scale mapping options',
  '`operation` 省略时使用当前绑定的 `context.scale`（两者均省略时报错）；\n`values` 省略时从 `context.dataView.rows` 提取绑定字段标量；`fieldType` 省略时取 `context.field.type`':
    'Uses the bound `context.scale` when `operation` is omitted (throws if both are omitted); extracts field scalars from `context.dataView.rows` when `values` is omitted; uses `context.field.type` when `fieldType` is omitted.',
  '显式指定或合成的比例尺操作；省略时取当前绑定 `context.scale`':
    'Explicit or synthesized scale operation; defaults to the bound `context.scale` when omitted',
  '覆盖训练值序列；省略时从 `dataView.rows` 按绑定字段提取标量':
    'Overrides training sample values; defaults to scalar values extracted from `dataView.rows` for the bound field',
  '覆盖字段测量类型；省略时取 `context.field.type`':
    'Overrides field measurement type; defaults to `context.field.type`',
  '比例尺未显式声明 `range` 时的默认输出范围': 'Fallback output range when the scale operation omits `range`',
  视觉通道绑定阶段可用的预绑定映射能力集合: 'Pre-bound mapping capabilities available during visual channel binding',
  按数值通道契约解析逐行有限数值与可选图例描述符:
    'Resolves per-row finite numeric values and an optional legend descriptor under the numeric channel contract',
  按颜色比例尺契约解析逐行颜色值与图例描述符:
    'Resolves per-row paint values and a legend descriptor under the color scale contract',
  按形状比例尺契约解析逐行形状值与符号图例描述符:
    'Resolves per-row shape values and a symbol legend descriptor under the shape scale contract',
  '按直接字段解析契约校验并解析非比例尺视觉值（绑定 `scale` 时报错）':
    'Validates and parses non-scaled visual values directly from field readings (throws when a `scale` is bound)',
  '解析绑定或合成比例尺操作为底层 `ScaleResolution`，与图例采样共享同一数学映射':
    'Resolves a bound or synthesized scale operation into a `ScaleResolution` shared with legend sampling',
  '按分类排序策略从值序列推导有序分类域（省略 `values` 时取绑定字段列，省略 `order` 时取 `field.order`）':
    'Derives an ordered categorical domain from values (defaults to the bound field column and `field.order`)',
  视觉通道当前绑定字段的只读元信息: 'Read-only metadata for the field currently bound to a visual channel',
  视觉通道绑定上下文: 'Visual channel binding context',
  '纯数据映射上下文，不感知图元形态、Core 宿主或主题调色板细节，统一由上层完成字段与比例尺预查；\n保留当前作用域的 `dataView` 以支持全列统计与自定义训练样本通道':
    'Pure data-mapping context agnostic of mark shapes, Core hosts, and theme palette internals—field and scale lookup are prepared upstream; retains the scoped `dataView` for column statistics and custom training samples.',
  '当前绑定字段的路径、已知测量类型与排序策略':
    'Path, known measurement type, and categorical order of the bound field',
  绑定的数据字段路径: 'Bound data field path',
  '字段在字段模型中已知的测量类型；未声明时为 `undefined`':
    'Known measurement type from the field model; `undefined` when undeclared',
  字段在字段模型中声明的分类排序策略: 'Categorical ordering declared for the field in the field model',
  '若绑定引用了具名比例尺，已由 `resolve` 层完成查表并校验存在性；未绑定比例尺时为 `undefined`':
    'Named scale operation already looked up and validated by the resolve layer; `undefined` when unbound',
  '当前图元作用域的有效数据视图（行集与字段模型）':
    'Effective data view (rows and field model) for the current mark scope',
  按绑定字段路径读取单行原始值: 'Reads the raw bound field value from a single data row',
  '当 `fieldType` 未声明时，基于当前数据视图惰性推断绑定字段测量类型':
    'Lazily infers the bound field measurement type from `dataView` when `fieldType` is undeclared',
  预绑定的通道映射能力集合: 'Pre-bound channel mapping capabilities',
  按通道名称索引的逐行视觉值求值函数: 'Per-row visual value evaluators indexed by channel name',
  '纯数据映射视觉通道定义（运行时对象，不进 IR）':
    'Pure data-mapping visual channel definition (runtime object; never serialized into IR)',
  '内置视觉通道、标签通道、坐标系伴生通道与用户自定义通道共用同一纯映射契约，\n只负责将数据字段映射为逐行视觉值与可选图例描述符；Core 场景树下沉由 `MarkLowerDefinition` 统一承担':
    'Built-in visual, label, coordinate-companion, and custom channels share one pure mapping contract that produces per-row visual values and optional legend descriptors; Core scene-tree emission is owned uniformly by `MarkLowerDefinition`.',
  '图例呈现形式；省略时该通道不参与图例呈现':
    'Legend presentation form; when omitted, this channel does not participate in legends',
  '`values` 统一存放所有已解析图元级通道的逐行求值器；\n`text` 与 `labelTexts` 独立保存内置文本与附属标签内容求值器，避免与自定义通道名碰撞；\n`scopeStyle` 存放解析期确定的未编码共享静态样式默认值；\n`defaultColor` 存放当前图层未绑定颜色时的默认系列色':
    '`values` holds per-row evaluators for all resolved mark-level channels; `text` and `labelTexts` store built-in main text and attached label content evaluators separately to avoid collisions with custom channel names; `scopeStyle` holds unencoded shared static style defaults; `defaultColor` holds the fallback series color when no color encoding is bound.',
  '透传到产出 `ValueChannelScaleDescriptor` 的图例呈现形式':
    'Legend presentation form forwarded to the produced `ValueChannelScaleDescriptor`',
  视觉通道绑定时的确定宿主消费面: 'Concrete host consumer surface during visual channel binding',
  '定义视觉通道，保留 `bind` 输出的强类型推断':
    'Defines a visual channel while preserving strongly typed `bind` output inference',
  包含注册键与绑定函数的纯数据映射视觉通道定义:
    'Pure data-mapping visual channel definition containing a registration key and bind function',
  '异构注册表存储的宽类型定义（零类型擦除、不暴露 `parseParams`，天然免疫裸对象错配与对象展开替换）':
    'Wide definition type for heterogeneous registry storage without type erasure or exposed `parseParams`, immune to raw-literal mismatch and object-spread replacement',
  '完整下沉上下文（内置四类图元与外部 `replace` 定义完全共用；不暴露原始 evaluator 与内部 collector）':
    'Full lowering context shared by built-in marks and custom `replace` definitions; hides raw evaluators and internal collectors',
  当前图元完成领域编译与前置解析后的只读几何输入:
    'Read-only compiled geometry input after domain compilation and pre-resolution',
  当前面板的坐标系运行时帧: 'Runtime coordinate frame of the current panel',
  正在下沉的图元声明: 'Authored mark declaration currently being lowered',
  '图元在 Plot `marks` 中的声明索引': 'Declaration index of the mark in Plot `marks`',
  '合并 Core 图形样式（含 `opacity` 各通道因子的权威合并语义）':
    'Merges Core graphic styles with authoritative per-factor `opacity` merging semantics',
  '来自 `mark.lower.params`（或经 `parseParams` 校验收窄后）的只读参数':
    'Read-only parameters from `mark.lower.params` (or narrowed by `parseParams`)',
  '按编译项或分段索引懒求值主通道（自动绑定该项精确诊断行游标）':
    'Lazily evaluates a mark-level channel for an item or segment index with exact row diagnostic cursor binding',
  '按编译项或分段索引懒求值附属标签通道（自动绑定该项精确诊断行游标）':
    'Lazily evaluates an attached-label channel for an item or segment index with exact row diagnostic cursor binding',
  读取当前项指定附属标签文本: 'Reads the resolved text block of an attached label for the given item',
  '读取当前项主文本（如 Point 文本图元）':
    'Reads the resolved main text block for the given item (e.g. text Point marks)',
  '仅 `path` 可用：按分段代表行（绑定 `representativeRowIndex`）求值 `fill` / `stroke` 通道与静态属性优先级':
    'Available for `path` only: evaluates `fill` / `stroke` channel vs static property precedence on the segment representative row (bound to `representativeRowIndex`)',
  解析期确定的未编码共享静态样式默认值: 'Unencoded shared static style defaults determined during resolution',
  '单个数据实例项的补丁上下文（Point / Interval / Link）':
    'Patch context for a single datum instance (Point, Interval, or Link)',
  '懒求值当前项（自动绑定精确行游标）指定主通道值':
    'Lazily evaluates a mark-level channel on the current item with exact row cursor binding',
  当前几何目标对应的数据实例身份: 'Datum instance identity for the current geometric target',
  '当前项在编译项数组中的 0-based 索引': '0-based index of the current item in the compiled items array',
  '懒求值当前项（自动绑定精确行游标）指定附属标签通道值':
    'Lazily evaluates an attached-label channel on the current item with exact row cursor binding',
  '来自 `mark.lower.params` 的只读参数': 'Read-only parameters from `mark.lower.params`',
  '当前项对应的数据行（独立无数据实例为 `undefined`）':
    'Data row for the current item (`undefined` for standalone data-less instances)',
  '图元下沉定义（内置与外部一等公民共用）':
    'Mark lowering definition shared as a first-class contract by built-in and custom extensions',
  单条数据项或路径分段的结构化下沉输出条目: 'Structured lowering output entry for a single datum item or path segment',
  '多子元素时显式指定承接 `anchorId` 与 `datumProvenance` 的主节点（须位于当前 `children` 中）':
    'Explicit primary node receiving `anchorId` and `datumProvenance` when emitting multiple children (must belong to `children`)',
  '产出的单个或多个 Core IR 子元素（数组不得为空）':
    'Single or multiple emitted Core IR child elements (arrays must be non-empty)',
  '对应 `compiled.items` 或 `compiled.segments` 的 0-based 索引（不得越界或重复）':
    '0-based index matching `compiled.items` or `compiled.segments` (must not be out-of-range or duplicated)',
  '可选已发射附属标签及原始索引列表，供 `patch.nodeLabel` / `patch.pathLabel` 精准定位':
    'Optional list of emitted attached labels with original declaration indices for targeted `patch.nodeLabel` / `patch.pathLabel` hooks',
  '可选显式正向定位坐标（省略时由框架从首项有效数组 position / 首条 move 推导）':
    'Optional explicit forward locator position (derived by the framework from the first array position or first move step when omitted)',
  可选已渲染系列标识: 'Optional rendered series identifier',
  '可选分组作用域输出（支持按色提升 `defaults` 与按系列分组）':
    'Optional grouped scope output supporting color-hoisted `defaults` and per-series grouping',
  分组子作用域的默认样式与属性: 'Default styles and properties on the grouped sub-scope',
  分组内包含的已发射条目: 'Emitted entries belonging to this group',
  '分组对应的系列标识（如有）': 'Series identifier for this group, if any',
  '已发射附属标签及其原始声明索引（兼容节点与路径标签）':
    'Emitted attached label paired with its original declaration index (supports node and path labels)',
  '对应 `properties.label` / `encodings.label` 的原始 0-based 声明索引':
    'Original 0-based declaration index in `properties.label` / `encodings.label`',
  '已写入 Core IR 中的目标标签对象引用': 'Reference to the emitted Core IR label object',
  '节点类图元（Point / Interval）的补丁上下文': 'Patch context for node-based marks (Point and Interval)',
  "`mode: 'replace'` 完整下沉器的统一结构化输出（支持顶层 `defaults` 与分组子作用域 `defaults` 两级结构）":
    "Unified structured output of a `mode: 'replace'` lowerer supporting two-level top and group `defaults`",
  '路径类图元（Path 分段 / Link 实例）的补丁上下文':
    'Patch context for path-based marks (Path segments and Link instances)',
  '懒求值代表行（自动绑定 `representativeRowIndex` 游标）指定主通道值':
    'Lazily evaluates a mark-level channel on the representative row (bound to `representativeRowIndex`)',
  懒求值代表行指定附属标签通道值: 'Lazily evaluates an attached-label channel on the representative row',
  正在下沉的路径图元声明: 'Authored path mark declaration currently being lowered',
  '分段代表行（`rows[0]`）': 'Representative row of the segment (`rows[0]`)',
  当前分段包含的数据行序列: 'Ordered data rows belonging to the current segment',
  '当前分段在 `compiled.segments` 中的 0-based 索引': '0-based index of the current segment in `compiled.segments`',
  '当前分段所属系列标识（非系列模式省略）': 'Series identifier of the current segment (omitted in single-path mode)',
  '路径分段的补丁上下文（Path 多行分段，不虚构单行 MarkInstance）':
    'Patch context for a multi-row Path segment (without fabricating a single-row MarkInstance)',
  '局部插入（`patch`）下沉定义（已由 `defineMarkLower` 闭包封装可选 `parseParams`，对外统一消费 `RawMarkLowerParams`）':
    'Patch lowering definition whose optional `parseParams` is closure-encapsulated by `defineMarkLower`, exposing uniform `RawMarkLowerParams` consumption',
  '局部补丁模式：先运行内置下沉器，再对产物执行补丁回调':
    'Patch mode: runs the built-in lowerer first, then applies patch hooks to the emitted output',
  下沉器全局唯一注册名: 'Globally unique registration name of the mark lowerer',
  '可选适用图元范围；省略时由 `patch` 宿主槽位决定':
    'Optional subset of supported mark types; inferred from declared `patch` host hooks when omitted',
  '节点宿主补丁处理器（至少声明 `node` 或 `nodeLabel` 之一）':
    'Node-host patch handlers (at least one of `node` or `nodeLabel` required)',
  '路径宿主补丁处理器（至少声明 `path` 或 `pathLabel` 之一）':
    'Path-host patch handlers (at least one of `path` or `pathLabel` required)',
  '可选适用图元范围；省略时适用于所有四类图元':
    'Optional subset of supported mark types; applies to all four built-in marks when omitted',
  同时支持节点与路径宿主的补丁处理器: 'Patch handlers supporting both node and path hosts',
  '完整下沉 / 完全自定义（`replace`）定义（按 `PlotMark` 分发以强绑定 `mark` 与 `compiled`，已由 `defineMarkLower` 闭包封装可选 `parseParams`）':
    'Full replacement (`replace`) definition distributed over `PlotMark` to couple `mark` and `compiled`, with optional `parseParams` closure-encapsulated by `defineMarkLower`',
  "内置四类图元下沉定义集合（保留名 `'point'`、`'interval'`、`'path'`、`'link'`，与外部自定义定义共享同一协议）":
    "Collection of the four built-in mark lowering definitions (reserved names `'point'`, `'interval'`, `'path'`, `'link'`), sharing the exact same protocol as custom extensions",
  '合并内置与外部自定义 Mark 下沉定义注册表': 'Merges built-in and custom Mark lowering definitions into one registry',
  '内置四类图元与外部自定义下沉器按同一 `name` 唯一注册；重复名称或与内置保留名冲突时抛出 `ProviderDuplicate`':
    'Registers built-in and custom lowerers uniquely by `name`; throws `ProviderDuplicate` on duplicates or built-in name collisions.',
  可选的外部自定义下沉定义列表: 'Optional list of custom mark lowering definitions',
  只读名称索引注册表: 'Read-only name-indexed mark lowering registry',
  '定义具名 Mark 下沉器（无 `parseParams` 的 `patch` 模式）':
    'Defines a named Mark lowerer (`patch` mode without `parseParams`)',
  '定义具名 Mark 下沉器（带 `parseParams` 的 `patch` 模式，在编译期关联参数并在运行时不可逆闭包封装）':
    'Defines a named Mark lowerer (`patch` mode with `parseParams`, associating typed params at compile time and encapsulating parsing in an irreversible runtime closure)',
  '定义具名 Mark 下沉器（无 `parseParams` 的 `replace` 模式）':
    'Defines a named Mark lowerer (`replace` mode without `parseParams`)',
  '定义具名 Mark 下沉器（带 `parseParams` 的 `replace` 模式，在编译期关联参数并在运行时不可逆闭包封装）':
    'Defines a named Mark lowerer (`replace` mode with `parseParams`, associating typed params at compile time and encapsulating parsing in an irreversible runtime closure)',
  通道名称配置: 'Channel name configuration',
  '图元下沉器序列化引用（字符串名称或 `{ name, params? }` 对象）':
    'Serializable mark lowerer reference (name string or `{ name, params? }` object)',
  '节点宿主补丁处理器（至少声明 `node` 或 `nodeLabel` 之一，禁止混入路径宿主处理器）':
    'Node-host patch handlers (at least one of `node` or `nodeLabel` required; path-host handlers are disallowed)',
  '路径宿主补丁处理器（至少声明 `path` 或 `pathLabel` 之一，禁止混入节点宿主处理器）':
    'Path-host patch handlers (at least one of `path` or `pathLabel` required; node-host handlers are disallowed)',
  各内置图元完成领域编译与目标解析后的只读几何输入:
    'Read-only compiled geometry inputs per built-in mark type after domain compilation and target resolution',
  点图元编译后的项列表与定向角色: 'Compiled point items and optional coordinate orientation role',
  区间图元编译后的投影单元列表: 'Compiled interval projected cell items and location source',
  '路径图元编译并转为 Core `IRStep[]` 后的分段列表': 'Compiled path segments already converted to Core `IRStep[]`',
  连线图元完成符号目标解析与缺测端点过滤后的项列表:
    'Compiled link items after symbolic target resolution and missing-endpoint filtering',
  已发射的节点或路径标签及其原始声明索引: 'Emitted node or path labels with their original declaration indices',
};

const missing = new Set<string>();

/** 从生成期翻译表读取说明，保留代码标识符 */
export const translatePlotChannel = (source: string): string => {
  const text = source.trim();
  if (translations[text] !== undefined) return translations[text];
  if (/\p{Script=Han}/u.test(text)) missing.add(text);
  return text;
};

/** 缺少英文说明时阻止生成英文参考 */
export const assertPlotChannelTranslated = (): void => {
  if (missing.size) throw new Error(`Missing channel translations: ${JSON.stringify([...missing], null, 2)}`);
};
