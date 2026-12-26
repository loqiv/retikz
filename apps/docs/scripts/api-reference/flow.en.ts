/** Flow API 页经人工核对的英文说明 */
const translations: Readonly<Partial<Record<string, string>>> = {
  '"step"': '"step"',
  '弯曲角度，单位为度': 'Bend angle in degrees',
  相对源到目标方向的弯曲侧: 'Bend side relative to the source-to-target direction',
  标识已经确定参数的弯曲参考路线: 'Identifies a bend reference route with resolved parameters',
  '按 source 到 target 排列的根局部参考端点':
    'Reference endpoints in root-local coordinates, ordered from source to target',
  '终点一侧控制方向的角度，单位为度': 'Control direction at the target endpoint, in degrees',
  控制曲线控制臂长度的松紧系数: 'Looseness factor controlling curve control-arm lengths',
  '从起点出发的切线角，单位为度': 'Outgoing tangent angle at the source endpoint, in degrees',
  选择布局已确定的参考路线种类: 'Selects the reference route kind resolved by layout',
  '按源到目标顺序排列的 Flow 根局部参考点':
    'Reference points in Flow root-local coordinates, ordered from source to target',
  轴对齐折线转角的圆角半径: 'Corner radius for axis-aligned polyline turns',
  本次编排已确定的物理宽度约束: 'Physical width constraint resolved for this layout execution',
  '以真实 Core 边界查询布局后的端点': 'Query positioned endpoints against real Core boundaries',
  已补全默认的关系端点布局约束: 'Relation endpoint layout constraints with effective defaults',
  持久化关系端点约束: 'Persistent relation endpoint constraints',
  '编译结果中可直接交给 Core 的端点目标': 'Compiled endpoint target ready for Core consumption',

  '起点 Entity 或 Group 的有效连接约束': 'Effective connection constraints for the source Entity or Group',
  '终点 Entity 或 Group 的有效连接约束': 'Effective connection constraints for the target Entity or Group',
  已分配起点: 'Assigned source endpoint',
  已分配终点: 'Assigned target endpoint',
  '支持端点选侧、固定锚点与自动分离': 'Supports side selection, fixed anchors and automatic endpoint separation',
  '目标 Entity 或 Group': 'Target Entity or Group',
  同侧落点许可: 'Connection point overlap policy',
  自动分配的指定侧: 'Required side for automatic placement',
  '作者固定的 Core 锚点': 'Authored fixed Core anchor',

  '基于完整的根局部元素边界计算关系路线和标签预留，不改变输入或元素位置':
    'Compute routes and label reservations from complete root-local element bounds without mutating inputs or moving elements',
  '已测量的布局输入，关系输出保持输入顺序': 'Measured layout input; relation outputs retain input order',
  '全部元素的最终根局部边界，与布局返回的元素一致':
    'Final root-local bounds for all elements, identical to the returned layout elements',
  '布局执行上下文，解析 smooth 经过点时必需': 'Layout execution context, required for resolving smooth waypoints',
  '按输入关系顺序排列的路由输出，由调用方与元素一起返回并接受布局输出校验':
    'Routes in input relation order, returned together with elements by the caller for layout output validation',
  '显式折点比例 0.25、0.5 或 0.75；省略时继承或中点优先自动避让，对齐端点保持直连':
    'Explicit turn fraction 0.25, 0.5 or 0.75; omission inherits or searches midpoint-first. Aligned endpoints stay straight',
  '显式或继承的间隙比例，省略时自动选择': 'Explicit or inherited gap fraction; omitted for automatic selection',
  '作者的有效比例；自动选择不重复存储': 'Effective authored fraction; automatic selection is not stored redundantly',

  'Flow Layout Definition 调用作者 placement 的同步执行边界':
    'Synchronous execution context for Flow placement and waypoint queries',
  与最终输出一致的全部根局部元素矩形: 'All root-local element bounds, identical to the final output',
  '作者指定或 Core 补全的控制臂倍率': 'Authored tangent multiplier or the Core default',
  关系终点身份: 'Relation target identity',
  关系起点身份: 'Relation source identity',
  '包含 source 和 target 的完整数值点列': 'Complete numeric knot chain including source and target',
  '已补全 tension 的经过点路由意图': 'Through-point routing intent with effective tension',
  '已解析的样条参考点列，保留合法重复点': 'Resolved spline reference knots, retaining valid repeats',
  '当前布局中的真实经过点查询，不持有跨编译缓存':
    'Real waypoint query within this layout, with no cross-compilation cache',
  '按已测量尺寸执行作者的固定排列，返回容器局部坐标中的边界和子项位置':
    'Execute authored placement using measured sizes and return container-local bounds and child positions',
  显式经过点样条: 'Explicit through-point spline',
  有序中间目标: 'Ordered intermediate Targets',
  '有序中间目标，不包括自动追加的关系终点':
    'Ordered intermediate Targets, excluding the automatically appended relation target',
  '正数控制臂倍率，使用 Core 默认值': 'Positive tangent multiplier using the Core default',
  '用真实 Graph 几何解析经过点，返回包含首尾的根局部点列':
    'Resolve waypoints against real Graph geometry, returning a root-local chain including endpoints',
  经过点样条: 'Through-point spline',
  二次贝塞尔输入: 'Quadratic Bezier input',
  三次贝塞尔输入: 'Cubic Bezier input',
  'Flow 根坐标控制点，省略时自动生成': 'Control in Flow root coordinates; omit for automatic generation',
  自动三次必须同时省略两个控制点: 'Automatic cubic input must omit both controls',
  'Flow 根坐标的起点切线控制点，显式值不可移动':
    'Source tangent control in Flow root coordinates; explicit values must not move',
  'Flow 根坐标的终点切线控制点，显式值不可移动':
    'Target tangent control in Flow root coordinates; explicit values must not move',
  '按 source 到 target 排列的中心参考端点': 'Center reference endpoints ordered from source to target',
  二次贝塞尔参考几何: 'Quadratic Bezier reference geometry',
  三次贝塞尔参考几何: 'Cubic Bezier reference geometry',
  '已确定的二次控制点，不是曲线经过点': 'Resolved quadratic control, not a point on the curve',
  已确定的起点切线控制点: 'Resolved source tangent control',
  已确定的终点切线控制点: 'Resolved target tangent control',
  支持既有完整输入语义的常规路由: 'Regular routing with its complete existing input semantics',
  支持的贝塞尔种类: 'Supported Bezier kind',
  '可消费的自动或显式输入，非空且无重复；Source 不填写 mode':
    'Supported automatic or explicit inputs; nonempty and unique. Source has no mode field',

  '自动或完整显式的贝塞尔输入，不存储可推导的 mode':
    'Automatic or complete explicit Bezier input without a redundant mode field',
  完整数值贝塞尔参考路线: 'Complete numeric Bezier reference route',
  每种路由及其可消费的作者输入语义: 'Each routing kind and its supported authoring modes',
  '默认路由种类，必须包含在 capabilities.routing 中':
    'Default routing kind, which must be declared in capabilities.routing',

  'Flow layout provider 使用的有效路由': 'Effective routing consumed by the Flow layout provider',
  'Flow layout relation 输入': 'Measured Flow layout relation input',
  省略时由布局比较左右候选: 'Omission lets layout compare left and right candidates',
  '省略时由布局比较 30、45、60 度；显式及继承值必须保留':
    'Omission lets layout compare 30, 45 and 60 degrees; explicit and inherited values must be preserved',
  'bend 参考几何，仅保留一个生效参数族': 'Bend reference geometry containing only the active parameter family',
  '一条 Flow relation 的根坐标系布局输出': 'Layout output for one Flow relation in root coordinates',
  '完整标签提供给布局的几何配置，不包含文字或外观':
    'Complete-label geometry provided to layout, excluding text and appearance',
  '完整标签的几何投影；空对象仍表示使用 Core 默认，紧凑标签省略此项':
    'Complete-label geometry; an empty object still requests Core defaults, while compact labels omit this field',
  '已测量的标签尺寸；无标签时省略': 'Measured label dimensions; omitted without a label',
  已补全参数的关系路由: 'Relation routing with effective parameters',
  已解析的语义箭头方向: 'Resolved semantic arrow direction',
  '布局已确定的参考路由，实际端点裁剪与箭头缩短由 Core 执行':
    'Reference route determined by layout; Core performs actual endpoint clipping and arrow shortening',
  '标签在 Flow 根坐标系中的预留矩形，倾斜标签使用旋转后的 AABB；有标签时必须提供，无标签时必须省略':
    'Reserved rectangle in Flow root coordinates, using the rotated AABB for sloped labels; required with a label and omitted otherwise',
  根坐标系中的有判别参考几何: 'Discriminated reference geometry in root coordinates',
  '终点 Entity 或 Group 的作者 id': 'Authored id of the target Entity or Group',
  '起点 Entity 或 Group 的作者 id': 'Authored id of the source Entity or Group',

  'Flow 声明与运行时扩展；由 adapter 在编译时组装 Source 和 provider':
    'Flow declarations and runtime extensions; the adapter assembles the Source and providers during compilation',
  'RetikzDiagramError 布局定义无效、名称冲突或默认布局未注册时抛出':
    'RetikzDiagramError is thrown for an invalid layout definition, conflicting names, or an unregistered default layout',
  '不含 namespace 与 type 的类型化 Flow 声明': 'Typed Flow declarations without namespace and type',
  '与 Core Theme 同名的 Diagram Theme definitions；使用命名主题时需提供匹配定义':
    'Diagram Theme definitions with the same name as a Core Theme; a named theme requires a matching definition',
  '与 Core Theme 同名的 Flow Theme definitions；使用命名主题时需提供匹配定义':
    'Flow Theme definitions with the same name as a Core Theme; a named theme requires a matching definition',
  传入的同一个布局定义对象: 'The same layout definition object passed in',
  '保留 input 对象引用的 embed 节点，不在此处执行布局':
    'An embed node that retains the input object reference without running layout here',
  '可交给 Core 编译器的只读 provider 贡献，包含 Flow 根入口及其依赖':
    'A readonly provider contribution for the Core compiler, including the Flow root entry and its dependencies',
  '扩展选项随 provider 保存，在编译组装时解析并校验':
    'Extension options are retained with the provider and resolved and validated when compilation assembles the definitions',
  '完整的布局定义；此函数仅保留类型并原样返回，注册时才校验':
    'A complete layout definition; this function preserves its type and returns it unchanged, with validation deferred to registration',
  '当前编译使用的布局名称，必须已注册；省略时使用内置 layered 布局':
    'The registered layout name used for compilation; omission selects the built-in layered layout',
  '按内置、自定义顺序排列的布局目录，标记当前默认项并省略布局回调':
    'A catalog ordered by built-in then custom layouts, marking the selected default and omitting layout callbacks',
  '自定义布局与默认布局选择；省略时列出内置布局并选择 layered':
    'Custom layouts and the default selection; omission lists built-in layouts and selects layered',
  '补入固定判别字段并复制目录与 children 数组的 Source；不执行布局或 Schema 解析':
    'Source with fixed discriminators added and catalog and children arrays copied, without layout execution or Schema parsing',
  '运行时扩展与默认布局选择；省略时使用空配置和内置能力':
    'Runtime extensions and the default layout selection; omission uses an empty configuration and built-in capabilities',
  '追加到内置布局目录的自定义定义；名称不能与不同定义重复':
    'Custom definitions appended to the built-in layout catalog; different definitions cannot share a name',
  '唯一且非空的注册名称，供 defaultFlowLayout 选择':
    'A unique, non-empty registration name selected through defaultFlowLayout',
  '非空的布局用途说明，供目录、工具和 LLM 查询':
    'A non-empty description of the layout purpose for catalogs, tools, and LLMs',
  '此布局支持的结构、箭头方向与路由；布局前据此检查输入':
    'Structures, arrow directions, and routing supported by this layout, used to check input before layout execution',
  'Source 和祖先配置均未指定时采用的方向、间距与路由':
    'Direction, spacing, and routing used when neither Source nor ancestor configuration specifies a value',
  '测量完成后同步计算几何；为全部元素返回 bounds，按输入顺序返回关系；每个固定 Layout 必须调用 context.placeLayout 一次':
    'Synchronously compute geometry after measurement: return bounds for every element and relations in input order, and call context.placeLayout once for each fixed Layout',
  'Flow Diagram Source root 的 InputEmbed adapter': 'InputEmbed adapter for a Flow Diagram Source root',
  'Flow Diagram embed 同时携带 Source authoring 输入与 definitions':
    'A Flow Diagram embed carries Source authoring input and definitions together',
  'Flow Diagram provider assembly 可注入的完整运行时能力':
    'Full runtime capabilities injected into a Flow Diagram provider assembly',
  'Flow Diagram 的持久化 Source IR': 'Persistable Source IR for a Flow Diagram',
  'Flow Entity 的 React 编写参数': 'React authoring props for a Flow Entity',
  'Flow Group 的 React 编写参数': 'React authoring props for a Flow Group',
  'Flow Layout 的 React 编写参数': 'React authoring props for a Flow Layout',
  'Flow Relation 的 React 编写参数': 'React authoring props for a Flow Relation',
  'Flow 批量 Entity 的 React 编写参数': 'React authoring props for a batch of Flow Entities',
  'Flow 批量 Relation 的 React 编写参数': 'React authoring props for a batch of Flow Relations',
  'FlowDiagram React 编写参数': 'React authoring props for FlowDiagram',
  '与 Core Theme 同名的 Flow Theme definitions': 'Flow Theme definitions sharing a Core Theme name',
  '与 Core Theme 同名的 Graph Theme definitions': 'Graph Theme definitions sharing a Core Theme name',
  '从同一次真实 registry 投影稳定的 JSON-safe catalog': 'Project a stable JSON-safe catalog from the live registry',
  '创建 Flow Diagram Source root 的 authoring embed 节点': 'Create an authoring embed for a Flow Diagram Source root',
  '创建 Flow Diagram 及全部 Graph / Foundation 依赖的完整provider contribution':
    'Create the complete provider contribution for Flow Diagram and its Graph and Foundation dependencies',
  '单次 Flow Diagram 编译产生的 renderer-neutral artifact':
    'Renderer-neutral artifact produced by one Flow Diagram compilation',
  '同步确定 Flow element bounds、relation route 与 label reservation 的布局定义':
    'Layout definition that synchronously determines Flow element bounds, relation routes, and label reservations',
  '在 FlowDiagram 根级批量声明 Relation': 'Declare a batch of Relations at the FlowDiagram root',
  '在当前位置批量声明 Flow Entity': 'Declare Flow Entities in a batch at the current position',
  '声明 FlowDiagram 中无外壳的作者指定布局': 'Declare an authored, shell-free Layout inside FlowDiagram',
  '声明 FlowDiagram 中的 Entity': 'Declare an Entity inside FlowDiagram',
  '声明 FlowDiagram 中的可见 Group': 'Declare a visible Group inside FlowDiagram',
  '声明 FlowDiagram 根级 Relation': 'Declare a Relation at the FlowDiagram root',
  '定义一个可注册的同步 Flow Layout': 'Define a registrable synchronous Flow Layout',
  '将 FlowDiagram Source root 接入 React 编写与 Layout 宿主':
    'Connect a FlowDiagram Source root to React authoring and the Layout host',
  '将类型化 Flow authoring 输入组装为唯一 Diagram Source IR':
    'Assemble typed Flow authoring input into one Diagram Source IR',
  '当前 assembly 选中的 Flow Layout definition 名称':
    'Name of the Flow Layout definition selected by the current assembly',
  '按 authoring 顺序展开的 Entity 文本或完整输入': 'Entity text or full input expanded in authoring order',
  '按 authoring 顺序展开的 endpoint tuple 或完整输入': 'Endpoint tuple or full input expanded in authoring order',
  '是否作为 Flow 根的完整 Relation 清单，启用后不能与其它 Relation marker 共存':
    'Whether this is the complete Relation list at the Flow root; if true, no other Relation marker may coexist',
  '是否作为当前 owner 的完整 Entity 清单，启用后不能与同 owner 的其它 Entity marker 共存':
    'Whether this is the complete Entity list for the current owner; if true, no other Entity marker may coexist',
  '根级 Flow Entity、Group、Layout 与 Relation markers': 'Root-level Flow Entity, Group, Layout, and Relation markers',
  '省略固定根判别字段的 Flow Diagram Vanilla authoring 输入':
    'Flow Diagram Vanilla authoring input without fixed root discriminators',
  '自定义 Entity kind definitions': 'Custom Entity kind definitions',
  '自定义 Entity predicate definitions': 'Custom Entity predicate definitions',
  '自定义 Entity role definitions': 'Custom Entity role definitions',
  '自定义 Flow Layout definitions': 'Custom Flow Layout definitions',
  '自定义 Relation kind definitions': 'Custom Relation kind definitions',
  '自定义 Relation predicate definitions': 'Custom Relation predicate definitions',
  '自定义 Relation role definitions': 'Custom Relation role definitions',
  '递归 Flow Entity、Group 或 Layout children': 'Recursive Flow Entity, Group, or Layout children',
  'Flow 根坐标系下已确定的二次控制点': 'Resolved quadratic control point in Flow root coordinates',
  'Flow 根坐标系下已确定的终点切线控制点': 'Resolved target tangent control point in Flow root coordinates',
  'Flow 根坐标系下已确定的起点切线控制点': 'Resolved source tangent control point in Flow root coordinates',
  'Flow 根坐标系下的二次控制点；省略时由布局自动求解':
    'Quadratic control point in Flow root coordinates; omitted for automatic layout solving',
  'Flow 根坐标系下的已确定参考路由': 'Resolved reference route in Flow root coordinates',
  'Flow 根坐标系下的终点切线控制点，布局须原样保留':
    'Target tangent control point in Flow root coordinates; layout must preserve it unchanged',
  'Flow 根坐标系下的起点切线控制点，布局须原样保留':
    'Source tangent control point in Flow root coordinates; layout must preserve it unchanged',
  'Flow 流程图的 Vanilla 编写输入（省略自动填充的 `namespace` 与 `type`）':
    'Vanilla authoring input for a Flow diagram (omitting auto-filled `namespace` and `type`)',
  'Flow 流程图编译装配所需的完整扩展配置': 'Complete extension options for Flow diagram compilation and assembly',
  '`<FlowDiagram>` 组件属性，支持独立渲染时的 `<Layout>` 宿主属性与自定义扩展定义':
    'Props for `<FlowDiagram>`, supporting `<Layout>` host props in standalone mode and custom extension definitions',
  '`<FlowEdge>` 声明组件属性': 'Props for the `<FlowEdge>` declaration component',
  '`<FlowEdges>` 批量声明组件属性': 'Props for the `<FlowEdges>` batch declaration component',
  '`<FlowGroup>` 声明组件属性': 'Props for the `<FlowGroup>` declaration component',
  '`<FlowLayout>` 声明组件属性': 'Props for the `<FlowLayout>` declaration component',
  '`<FlowNode>` 声明组件属性': 'Props for the `<FlowNode>` declaration component',
  '`<FlowNodes>` 批量声明组件属性': 'Props for the `<FlowNodes>` batch declaration component',
  '`flowDiagram()` 接收的流程图配置项，包含流程图数据与自定义扩展定义':
    'Options accepted by `flowDiagram()`, containing Flow diagram data and custom extension definitions',
  三次贝塞尔参考路线标识: 'Cubic Bezier reference route discriminator',
  与输入关系顺序一致的路由输出列表: 'Route outputs ordered identically to input relations',
  '为 `true` 时表示本清单已声明当前容器的全部直接节点，不可与同容器内其他节点声明混用':
    'When `true`, this list declares all direct nodes in the current container and cannot coexist with other node declarations',
  '为 `true` 时表示本清单已声明整张流程图的全部边，不可与其他边声明混用':
    'When `true`, this list declares all edges in the Flow diagram and cannot coexist with other edge declarations',
  二次贝塞尔参考路线标识: 'Quadratic Bezier reference route discriminator',
  二次贝塞尔路由标识: 'Quadratic Bezier routing discriminator',
  '从当前生效的 Flow 布局注册表生成可 JSON 序列化的布局目录，供外部工具查询可用能力与默认配置':
    'Generate a JSON-serializable layout catalog from the active Flow layout registry for external tool queries',
  从起点到终点排列的根坐标系参考端点: 'Reference endpoints in root coordinates ordered from source to target',
  从起点到终点排列的端点中心参考坐标: 'Endpoint center reference coordinates ordered from source to target',
  '传递给 Flow 布局回调的有效路由输入': 'Effective routing input passed to the Flow layout callback',
  传递给布局回调的单条关系输入: 'Measured relation input passed to the layout callback',
  '边在输入 `edges` 数组中的从零索引': 'Zero-based index of the edge in the input `edges` array',
  端点查询对应的原始边索引与端点角色: 'Original edge index and endpoint side for an endpoint query',
  '依据真实 Core 节点几何查询关系端点在 Flow 根坐标系中的落点坐标':
    'Query edge endpoint coordinates in Flow root space against actual Core node geometry',
  '依据真实 Core 几何解析穿点样条的全部参考点坐标':
    'Resolve all reference coordinates of a through-point spline against actual Core geometry',
  '全局唯一的非空布局注册名称，供 `defaultFlowLayout` 选择':
    'Globally unique nonempty layout registration name selected by `defaultFlowLayout`',
  '全部元素在 Flow 根坐标系中的最终矩形列表': 'Final bounding rectangles of all elements in Flow root coordinates',
  全部元素的最终根坐标系布局矩形: 'Final root-coordinate layout bounds for all elements',
  '关系标签在 Flow 根坐标系中的预留矩形（倾斜标签按旋转后包围盒计）；有标签时必填，无标签时省略':
    'Reserved label rectangle in Flow root coordinates (rotated AABB for sloped labels); required with a label and omitted otherwise',
  关系终点目标: 'Relation target endpoint',
  关系起点目标: 'Relation source endpoint',
  '分组内包含的 `<FlowNode>`、`<FlowNodes>`、`<FlowGroup>` 或 `<FlowLayout>` 子节点':
    'Direct `<FlowNode>`, `<FlowNodes>`, `<FlowGroup>`, or `<FlowLayout>` children inside the group',
  '创建 Flow 流程图嵌入节点，用于嵌入 Vanilla 场景中':
    'Create a Flow diagram embed node for embedding in a Vanilla scene',
  '创建包含 Flow 流程图及其全部外框、布局与图例传递依赖的完整提供者贡献':
    'Create the complete provider contribution for Flow diagram and all transitive frame, layout, and legend dependencies',
  包含起止端点与有序中间点的完整根坐标系点列:
    'Complete root-coordinate point sequence including source, ordered waypoints, and target',
  单折角参考路线标识: 'Single-elbow reference route discriminator',
  '单条关系在 Flow 根坐标系中的布局输出': 'Layout output for one relation in Flow root coordinates',
  '单次 Flow 流程图编译输出的渲染器无关布局产物':
    'Renderer-neutral layout artifact produced by one Flow diagram compilation',
  '原样返回传入的定义对象，用于提供类型推断与约束检查':
    'Returns the passed definition unchanged for type inference and constraint checking',
  '可 JSON 序列化的 Flow 流程图输入': 'JSON-serializable Flow diagram input',
  '可 JSON 序列化的边端点声明（字符串 `id` 或带约束对象）':
    'JSON-serializable edge endpoint declaration (string `id` or constrained object)',
  '可供 Vanilla 场景消费的嵌入节点': 'Embed node ready for Vanilla scene consumption',
  '可直接传入场景编译器的只读 `CoreProviderContribution`':
    'Readonly `CoreProviderContribution` ready for the scene compiler',
  '可选的 Flow 与 Link 扩展配置，默认为空对象': 'Optional Flow and Link extension options; defaults to empty object',
  '同侧落点策略（允许重合或自动均分分离）': 'Same-side connection point policy (allow overlap or separate evenly)',
  '同步执行布局计算，为全部元素返回边界并按原序返回关系路由':
    'Synchronously execute layout, returning bounds for all elements and routes in input order',
  '同步计算 Flow 元素边界、关系路由与标签预留区域的布局定义契约':
    'Layout definition contract that synchronously computes Flow element bounds, routes, and label reservations',
  '固定的 Core 精确锚点': 'Fixed exact Core anchor',
  '在 `<FlowDiagram>` 内声明带可见外框与自动布局能力的 Flow 分组容器':
    'Declare a visible Flow group container with automatic layout inside `<FlowDiagram>`',
  '在 `<FlowDiagram>` 内声明用于线性或网格固定排布的不可见 Flow 容器':
    'Declare an invisible Flow container for fixed linear or grid placement inside `<FlowDiagram>`',
  '在 `<FlowDiagram>` 根级声明单条 Flow 边': 'Declare a single Flow edge at the `<FlowDiagram>` root',
  '在 `<FlowDiagram>` 根级批量声明多条 Flow 边': 'Declare multiple Flow edges in a batch at the `<FlowDiagram>` root',
  '在 `<FlowDiagram>`、`<FlowGroup>` 或 `<FlowLayout>` 内声明单个 Flow 节点':
    'Declare a single Flow node inside `<FlowDiagram>`, `<FlowGroup>`, or `<FlowLayout>`',
  '在 `<FlowDiagram>`、`<FlowGroup>` 或 `<FlowLayout>` 内批量声明多个 Flow 节点':
    'Declare multiple Flow nodes in a batch inside `<FlowDiagram>`, `<FlowGroup>`, or `<FlowLayout>`',
  '基于全部元素的最终根坐标系边界计算所有关系的端点分配、参考路线与标签预留框':
    'Compute endpoint assignments, reference routes, and label reservations from final root-coordinate element bounds',
  '声明一条可供 `FlowDiagramDefinitionOptions.flowLayouts` 注册的同步 Flow 布局定义':
    'Declare a synchronous Flow layout definition registrable via `FlowDiagramDefinitionOptions.flowLayouts`',
  '声明该布局支持的结构、方向与路由能力矩阵':
    'Declare the structure, direction, and routing capability matrix supported by this layout',
  多段正交参考路线标识: 'Multi-segment orthogonal reference route discriminator',
  '完整标签对象的几何定位配置；紧凑文本标签省略此项':
    'Geometry placement options for complete label objects; omitted for compact text labels',
  '完整的 Flow 布局定义': 'Complete Flow layout definition',
  '容器内包含的 `<FlowNode>`、`<FlowNodes>`、`<FlowGroup>` 或 `<FlowLayout>` 子节点':
    'Direct `<FlowNode>`, `<FlowNodes>`, `<FlowGroup>`, or `<FlowLayout>` children inside the container',
  对单个固定排列容器执行内置线性或网格排版: 'Run built-in linear or grid placement for one fixed container',
  '将 Vanilla 流程图嵌入节点转换为流程图 IR 并声明依赖提供者的适配器':
    'Adapter that lowers a Vanilla Flow diagram embed node to Flow IR and declares provider dependencies',
  '将 Vanilla 流程图输入补全固定标识，组装为 `IRFlowDiagram`':
    'Attach fixed discriminators and assemble Vanilla Flow diagram input into `IRFlowDiagram`',
  已分配的终点目标: 'Assigned target endpoint',
  已分配的起点目标: 'Assigned source endpoint',
  已测量的布局计算输入: 'Measured layout computation input',
  '已补全 `tension` 默认值的显式穿点样条路由输入':
    'Explicit through-point spline routing input with effective `tension`',
  已补全参数的有效路由配置: 'Effective routing configuration with resolved parameters',
  已补全默认值的关系端点布局约束: 'Relation endpoint layout constraints with defaults resolved',
  '已解析并可直接下沉给 Core 的边端点目标': 'Resolved edge endpoint target ready for Core lowering',
  布局回调执行期间由编排层提供的同步几何与固定排列辅助上下文:
    'Synchronous geometry and fixed-placement helper context provided during layout execution',
  布局定义支持的单个路由种类及其可消费的输入模式:
    'Single routing kind and supported input modes of a layout definition',
  '布局定义无效、名称冲突或默认布局未注册时抛出对应错误码':
    'Throws on invalid layout definition, duplicate names, or unregistered default layout',
  '布局执行上下文（解析 `smooth` 经过点或显式锚点时必需）':
    'Layout execution context (required when resolving `smooth` waypoints or explicit anchors)',
  '布局输出中单条关系的参考路由（端点边界裁剪与箭头缩短由 Core 在渲染前执行）':
    'Reference route for one relation in layout output (Core clips boundaries and shortens arrows before rendering)',
  '布局输出中已确定的 `bend` 参考几何路线': 'Resolved `bend` reference route in layout output',
  布局输出中已确定的数值贝塞尔参考路线: 'Resolved numeric Bezier reference route in layout output',
  布局输出中已解析的穿点样条参考点列: 'Resolved through-point spline knots in layout output',
  "带 `namespace: 'link'` 与 `type: 'flow'` 的流程图 IR": "Flow diagram IR with `namespace: 'link'` and `type: 'flow'`",
  弯曲参考路线标识: 'Bend reference route discriminator',
  '当前元素在同级列表中的稳定声明身份，映射到 IR 的 `key` 字段；不会读取 React 保留的 `key` 属性':
    'Stable sibling identity mapped to IR `key`; does not read React’s reserved `key` prop',
  '扩展配置会随提供者携带，在编译装配阶段统一合并与校验':
    'Extension options travel with the provider and are merged and validated during compile assembly',
  '折线转角圆角半径，单位为用户单位': 'Polyline corner radius in user units',
  '按内置优先、自定义在后的顺序排列的布局目录条目数组':
    'Layout catalog entries ordered with built-ins first followed by custom definitions',
  '按名称与 Core Theme 关联的 Link 主题定义；使用命名主题时需提供对应定义':
    'Link theme definitions matched by Core Theme name; named themes require a matching definition',
  '按名称与 Core Theme 关联的 Flow 主题定义；使用命名主题时需提供对应定义':
    'Flow theme definitions matched by Core Theme name; named themes require a matching definition',
  按起点到终点排列的根坐标系参考点列: 'Root-coordinate reference points ordered from source to target',
  按顺序排列的中间目标点列表: 'Ordered list of intermediate target points',
  '按顺序经过的中间 Core 目标点列表（关系终点会自动追加至末尾）':
    'Ordered intermediate Core targets (relation target is appended automatically)',
  控制曲线弯曲松紧程度的控制臂倍率: 'Control-arm multiplier governing curve looseness',
  提供给布局阶段用于计算标签预留位置的几何配置片段:
    'Geometry placement subset supplied to layout for label reservation',
  '支持常规路由策略（直线、正交、折角、弯曲或穿点样条）':
    'Supports regular routing kinds (straight, orthogonal, elbow, bend, or smooth)',
  '支持的求解模式（自动或显式控制点），须非空且无重复':
    'Supported solving modes (automatic or explicit controls); nonempty and unique',
  支持的贝塞尔路由种类: 'Supported Bezier routing kind',
  显式控制点的三次贝塞尔路由标识: 'Explicit-control cubic Bezier routing discriminator',
  有序节点声明列表: 'Ordered list of node declarations',
  有序边声明列表: 'Ordered list of edge declarations',
  '本次编译选用的 Flow 布局名称，须已注册': 'Registered Flow layout name selected for this compilation',
  '样条控制臂张力倍率（正数），省略时已由 Core 默认值补全':
    'Positive spline tangent multiplier; Core default applied when omitted',
  '流程图根级声明节点（`<FlowNode>`、`<FlowNodes>`、`<FlowGroup>`、`<FlowLayout>`、`<FlowEdge>`、`<FlowEdges>` 及 `Fragment`）':
    'Root Flow declarations (`<FlowNode>`, `<FlowNodes>`, `<FlowGroup>`, `<FlowLayout>`, `<FlowEdge>`, `<FlowEdges>`, and `Fragment`)',
  '流程图根组件，支持独立渲染与嵌入外层 `<Layout>` 两种模式':
    'Root Flow diagram component supporting both standalone rendering and embedding inside an outer `<Layout>`',
  '流程图节点、分组、布局、边、展示外框及可选扩展定义':
    'Flow nodes, groups, layouts, edges, presentation frame, and optional extension definitions',
  '测量得到的关系标签尺寸；无标签时省略': 'Measured relation label dimensions; omitted without a label',
  '生效的显式转折比例；自动搜索产生时不填写':
    'Active explicit turn fraction; omitted when selected by automatic search',
  生效的样条张力倍率: 'Active spline tension multiplier',
  目标实体或分组标识: 'Target node or group ID',
  直线参考路线标识: 'Straight reference route discriminator',
  相对起止方向的弯曲侧: 'Bend side relative to source-to-target direction',
  '省略 `namespace` 与 `type` 的流程图输入': 'Flow diagram input omitting `namespace` and `type`',
  穿点样条参考路线标识: 'Through-point spline reference route discriminator',
  穿点样条路由标识: 'Through-point spline routing discriminator',
  约束端点落在目标元素的指定侧边: 'Constrain endpoint placement to a specific side of the target element',
  终点实体或分组的连接约束: 'Connection constraints for the target node or group',
  '终点接入切线角，单位为度': 'Incoming tangent angle at target in degrees',
  '自动求解模式下须与 `control1` 一同省略': 'Must be omitted together with `control1` in automatic mode',
  '自动求解模式下须与 `control2` 一同省略': 'Must be omitted together with `control2` in automatic mode',
  自动求解的三次贝塞尔路由标识: 'Automatic cubic Bezier routing discriminator',
  '自定义布局列表与默认布局名称；省略时列出内置布局并标记 `layered` 为默认':
    'Custom layouts and default layout name; omission lists built-in layouts with `layered` as default',
  '贝塞尔路由输入：省略控制点时由布局自动求解，显式提供控制点时按固定几何使用':
    'Bezier routing input: automatic solving when controls are omitted, fixed geometry when controls are explicit',
  '贝塞尔路由输入：省略控制点时由布局自动求解，显式提供控制点（数值坐标或 Core `IRTarget`）时按固定几何使用':
    'Bezier routing input: automatic solving when controls are omitted, fixed geometry when numeric positions or Core `IRTarget` controls are explicit',
  'Flow 根坐标系下的二次控制点（数值坐标或 Core `IRTarget`）；省略时由布局自动求解':
    'Quadratic control point (numeric position or Core `IRTarget`) in Flow root coordinates; omitted for automatic solving',
  'Flow 根坐标系下的起点切线控制点（数值坐标或 Core `IRTarget`），布局须原样保留':
    'Source tangent control point (numeric position or Core `IRTarget`) in Flow root coordinates; preserved by layout',
  'Flow 根坐标系下的终点切线控制点（数值坐标或 Core `IRTarget`），布局须原样保留':
    'Target tangent control point (numeric position or Core `IRTarget`) in Flow root coordinates; preserved by layout',
  '起点出发切线角，单位为度': 'Outgoing tangent angle at source in degrees',
  起点实体或分组的连接约束: 'Connection constraints for the source node or group',
  '输入与祖先作用域均未指定时采用的默认方向、间距与路由':
    'Default direction, spacing, and routing used when neither input nor ancestors specify them',
  '输入树中每个固定排列容器均须调用一次 `context.placeLayout`':
    'Must call `context.placeLayout` once for each fixed-placement container in the input tree',
  '通过真实 Core 几何解析穿点样条经过点的查询参数':
    'Query parameters for resolving through-point spline waypoints against actual Core geometry',
  面向开发者与工具的非空布局用途说明: 'Nonempty layout purpose description for developers and tools',
  '额外注册的自定义 Flow 布局定义；同名冲突时抛出错误':
    'Additional custom Flow layout definitions; throws on duplicate names',
};

const missing = new Set<string>();

/** 缺译时记录原文，完成整页投影后统一报错 */
export const translateFlowApiReference = (source: string): string => {
  if (['', '—', 'false', '[]', '[0,0]', 'layeredFlowLayoutDefinition.name'].includes(source)) return source;

  const value = translations[source.replace(/\r/g, '')];
  if (value !== undefined) return value;

  missing.add(source);

  return source;
};

/** 阻止缺译的英文 include 写入页面 */
export const assertFlowApiReferenceTranslated = (): void => {
  if (missing.size === 0) return;
  throw new Error(`Flow API translations missing:\n${[...missing].sort().join('\n')}`);
};
