const translations: Partial<Record<string, string>> = {
  '分支方向与净间距覆盖值，由布局解析补齐缺省项':
    'Overrides for branch direction and clear gaps; layout resolution fills omitted values',
  '共享节点目录，保留各节点可省略的尺寸与外观字段':
    'Shared node catalog preserving optional size and appearance fields on each node',
  保留节点与布局缺省值尚未物化的分支图作者输入:
    'Branch authoring input with node and layout defaults not yet materialized',
  能力提供者的注册键: 'provider key',
  'Core 节点的位置': 'Core Node position',
  平级节点与有序分支声明: 'Flat node and ordered branch declarations',
  '将 BranchDiagram Source root 接入 React 编写与 Layout 宿主':
    'Connect a BranchDiagram Source root to React authoring and the Layout host',
  'Branch JSX 作者属性': 'Branch JSX authoring props',
  '声明一个共享节点；位置由 Branch 布局决定': 'Declare a shared node positioned by Branch layout',
  'Branch 节点声明属性': 'Branch node declaration props',
  '声明 BranchDiagram 内一条有序路径': 'Declare an ordered path inside BranchDiagram',
  有序节点路径声明属性: 'Ordered node path declaration props',
  '创建 Branch Diagram Source root 的 authoring embed 节点':
    'Create an authoring embed for a Branch Diagram Source root',
  'Branch Diagram embed 同时携带 Source authoring 输入与 definitions':
    'A Branch Diagram embed carries Source authoring input and definitions',
  '追加的命名布局，不能覆盖其他定义': 'Additional named layouts; existing definitions cannot be overridden',
  '缺省使用 lanes': 'Uses lanes by default',
  '与 Core Theme 同名的 Diagram Theme definitions；使用命名主题时需提供匹配定义':
    'Diagram theme definitions matching the Core theme name; named themes require a matching definition',
  '自定义 Entity kind definitions': 'Custom Entity kind definitions',
  '自定义 Entity predicate definitions': 'Custom Entity predicate definitions',
  '自定义 Entity role definitions': 'Custom Entity role definitions',
  '与 Core Theme 同名的 Graph Theme definitions': 'Graph theme definitions matching the Core theme name',
  '自定义 Relation kind definitions': 'Custom Relation kind definitions',
  '自定义 Relation predicate definitions': 'Custom Relation predicate definitions',
  '自定义 Relation role definitions': 'Custom Relation role definitions',
  'Branch 声明与运行时扩展；由 adapter 在编译时组装 Source 和 provider':
    'Branch declarations and runtime extensions; the adapter assembles Source and providers during compilation',
  '保留 input 对象引用的 embed 节点，不在此处执行布局': 'An embed retaining the input reference; no layout runs here',
  '将类型化作者输入组装为唯一 Branch Source，不物化默认值':
    'Assemble typed authoring input into a single Branch Source without materializing defaults',
  '省略固定判别字段的 Branch Diagram 作者输入': 'Branch Diagram authoring input without fixed discriminators',
  'Branch 有序路径的作者输入': 'Authoring input for an ordered Branch path',
  'Branch 节点的作者输入': 'Branch node authoring input',
  'Branch Diagram Source root embed 的稳定 kind': 'Stable embed kind for a Branch Diagram Source root',
  'Branch Diagram Source root 的 InputEmbed adapter': 'InputEmbed adapter for a Branch Diagram Source root',
  '从 adapter props 提取只供 Branch provider assembly 使用的 definitions':
    'Extract definitions for Branch provider assembly from adapter props',
  '创建可一次性传给 Vanilla normalize 的 Branch Diagram adapter 集合':
    'Create the Branch Diagram adapter collection for Vanilla normalization',
  'Branch 与基础 Diagram / Graph 的运行时定义选项':
    'Runtime definition options for Branch and the underlying Diagram and Graph',
  '内置和自定义 Branch 布局的统一同步协议': 'Shared synchronous protocol for built-in and custom Branch layouts',
  布局语义说明: 'Description of layout semantics',
  '完整支持有序分支、主线与测量占位的同步确定性布局':
    'Synchronous deterministic layout supporting ordered branches, the main path, and measured occupancy',
  全局唯一布局名称: 'Globally unique layout name',
  '同步布局的输入；节点保持稳定拓扑序，分支保持声明序':
    'Synchronous layout input with nodes in stable topological order and branches in declaration order',
  唯一有序连接事实源: 'Single source of truth for ordered connections',
  已解析的布局意图: 'Resolved layout intent',
  显式主分支: 'Explicit main branch',
  共享节点只出现一次: 'Each shared node occurs once',
  'Branch 布局所需的真实节点测量': 'Actual node measurements required by Branch layout',
  '作者节点 id': 'Authored node ID',
  原点处标记占位: 'Marker allocation at the origin',
  原点处含标注的可见包络: 'Visible envelope at the origin, including labels',
  '一个节点的 drawing-local 布局位置': 'One node position in drawing-local coordinates',
  '非负轨道编号；不是作者分支身份': 'Nonnegative lane index, not an authored branch identity',
  '原子布局结果，最终路径裁剪由 Core 执行': 'Atomic layout result; Core performs final path clipping',
  每个节点恰好一份几何: 'Exactly one geometry entry per node',
  每个有向相邻段恰好一份路由: 'Exactly one route per directed adjacent segment',
  唯一有向相邻段的参考路由: 'Reference route for a unique directed adjacent segment',
  'Core 圆角请求半径': 'Requested Core corner radius',
  包含端点中心的参考折线: 'Reference polyline including endpoint centers',
  '起点节点 id': 'Source node ID',
  '终点节点 id': 'Target node ID',
  'Branch composite 的公开 provider key': 'Public provider key for the Branch composite',
  '保持主线、共享节点与稳定推进的内置轨道布局':
    'Built-in lane layout preserving the main path, shared nodes, and stable progression',
  '携带布局和主题定义的 Branch provider': 'Branch provider carrying layout and theme definitions',
  '完整 Branch、Graph 与展示装配依赖贡献':
    'Complete dependency contribution for Branch, Graph, and presentation assembly',
  '定义与内置项共享调用和验证链的 Branch 布局':
    'Define a Branch layout using the same execution and validation chain as built-in layouts',
  '分支图根组件，支持独立渲染与嵌入外层 `<Layout>` 两种模式':
    'Root Branch diagram component supporting both standalone rendering and embedding inside an outer `<Layout>`',
  '`<BranchDiagram>` 组件属性，支持独立渲染时的 `<Layout>` 宿主属性与自定义扩展定义':
    'Props for `<BranchDiagram>`, supporting `<Layout>` host props in standalone mode and custom extension definitions',
  '通过平级 `<BranchNode>` 与 `<Branch>` 子节点声明共享节点和分支路径；嵌入外层 `<Layout>` 时，需将 `width`、`renderer` 等宿主属性移至外层 `<Layout>`，否则抛出 `RetikzLaneReactError`':
    'Declare shared nodes and branch paths via flat `<BranchNode>` and `<Branch>` children; when embedded in an outer `<Layout>`, move host props such as `width` and `renderer` to the outer `<Layout>` or `RetikzLaneReactError` is thrown',
  '平级排列的 `<BranchNode>` 与 `<Branch>` 声明（支持 `Fragment` 分组）':
    'Flat `<BranchNode>` and `<Branch>` declarations (supports `Fragment` grouping)',
  '在 `<BranchDiagram>` 内声明一个共享分支节点，其最终坐标由分支布局算法计算':
    'Declare a shared branch node inside `<BranchDiagram>`; its final coordinates are computed by the branch layout algorithm',
  '`<BranchNode>` 声明组件属性': 'Props for the `<BranchNode>` declaration component',
  '在 `<BranchDiagram>` 内声明一条按节点顺序连接的分支路径':
    'Declare an ordered branch path inside `<BranchDiagram>` connecting adjacent nodes',
  '`<Branch>` 声明组件属性': 'Props for the `<Branch>` declaration component',
  '创建 Branch 分支图嵌入节点，用于嵌入 Vanilla 场景中':
    'Create a Branch diagram embed node for embedding in a Vanilla scene',
  '`branchDiagram()` 接收的分支图配置项，包含分支图数据与自定义扩展定义':
    'Options accepted by `branchDiagram()`, containing branch diagram data and custom extension definitions',
  '额外注册的命名 Branch 布局定义；同名冲突时抛出错误':
    'Additional named Branch layout definitions; throws on duplicate names',
  '默认采用的 Branch 布局名称': 'Default Branch layout name',
  '按名称与 Core Theme 关联的 Lane 主题定义；使用命名主题时需提供对应定义':
    'Lane theme definitions matched by Core Theme name; named themes require a matching definition',
  '可选的推进方向与净间距覆盖，省略项由布局解析补齐':
    'Optional progression direction and net gap overrides; omitted values are resolved by layout',
  '共享节点目录，按声明顺序作为拓扑平局决胜依据':
    'Shared node catalog ordered as the topological tie-breaking sequence',
  '分支图节点、分支路径、展示外框及可选扩展定义':
    'Branch nodes, paths, presentation frame, and optional extension definitions',
  '可供 Vanilla 场景消费的嵌入节点': 'Embed node ready for Vanilla scene consumption',
  '将 Vanilla 分支图输入补全固定标识并组装为 `IRBranchDiagram`':
    'Attach fixed discriminators and assemble Vanilla branch diagram input into `IRBranchDiagram`',
  '分支图的 Vanilla 编写输入（省略自动填充的 `namespace` 与 `type`）':
    'Vanilla authoring input for a Branch diagram (omitting auto-filled `namespace` and `type`)',
  '省略 `namespace` 与 `type` 的分支图输入': 'Branch diagram input without `namespace` and `type`',
  "带 `namespace: 'lane'` 与 `type: 'branch'` 的分支图 IR":
    "Branch diagram IR with `namespace: 'lane'` and `type: 'branch'`",
  '单条有序分支路径的 Vanilla 编写输入': 'Vanilla authoring input for one ordered branch path',
  '分支节点的 Vanilla 编写输入': 'Vanilla authoring input for a Branch node',
  'Branch 分支图嵌入节点的稳定标识': 'Stable kind identifier for a Branch diagram embed node',
  '将 Vanilla 分支图嵌入节点转换为分支图 IR 并声明依赖提供者的适配器':
    'Adapter that lowers a Vanilla Branch diagram embed node to Branch IR and declares provider dependencies',
  'Branch 图编译装配所需的扩展配置': 'Extension options for Branch diagram compilation and assembly',
  '内置与自定义 Branch 布局共享的同步布局定义契约':
    'Shared synchronous layout definition contract for built-in and custom Branch layouts',
  面向开发者与工具的布局用途说明: 'Layout purpose description for developers and tools',
  '根据已测量节点与有序分支同步计算节点位置、泳道和连接段路由':
    'Synchronously compute node positions, lanes, and segment routes from measured nodes and ordered branches',
  全局唯一的布局注册名称: 'Globally unique layout registration name',
  单个分支节点在绘图局部坐标系中的布局结果: 'Layout output for one branch node in drawing-local coordinates',
  对应的节点标识: 'Corresponding node ID',
  '分配给该节点的非负泳道索引（从 `0` 开始）': 'Assigned nonnegative lane index starting from `0`',
  节点在绘图局部坐标系中的中心坐标: 'Node center coordinates in drawing-local coordinates',
  'Branch 同步布局回调的完整输出（节点几何边界裁剪与圆角绘制由 Core 负责）':
    'Complete output of a synchronous Branch layout callback (Core handles boundary clipping and corner rounding)',
  所有输入节点各自唯一的布局位置与泳道结果: 'Unique layout position and lane result for every input node',
  所有有向相邻连接段各自唯一的参考路由结果: 'Unique reference route for every directed adjacent segment',
  单个有向相邻连接段的参考路由结果: 'Reference route for a single directed adjacent segment',
  '转角圆角半径，单位为用户单位': 'Corner radius in user units',
  '起止点分别对齐两端节点中心的参考折线点列（至少包含两个点）':
    'Reference polyline points starting and ending at endpoint node centers (at least two points)',
  起点节点标识: 'Source node ID',
  终点节点标识: 'Target node ID',
  'Branch 同步布局回调的完整输入；节点已按稳定拓扑序排列，分支保持原始声明顺序':
    'Complete input to a synchronous Branch layout callback; nodes are topologically ordered and branches preserve declaration order',
  '有序分支路径列表，相邻节点引用即构成一条有向连接段':
    'Ordered branch paths where adjacent node references form directed segments',
  已补全默认值的布局方向与间距参数: 'Resolved layout direction and spacing parameters with defaults applied',
  '可选的主分支标识，其全部节点须落在同一泳道': 'Optional main branch ID whose nodes remain on a single lane',
  去重后的共享节点测量列表: 'Deduplicated list of shared node measurements',
  '传递给 Branch 布局的单个节点测量结果': 'Measurement of one node passed to Branch layout',
  节点的唯一标识: 'Unique node ID',
  节点位于原点时标记本体的占位矩形: 'Marker allocation rectangle at the origin',
  节点位于原点时包含外部标签在内的完整可见包络: 'Complete visible envelope at the origin including outside labels',
  '可 JSON 序列化的分支图输入，保留可省略的节点默认值与布局缺省项':
    'JSON-serializable Branch diagram input retaining optional node and layout defaults',
  'Branch 分支图复合组件提供者的唯一标识键': 'Unique provider key for the Branch diagram composite',
  '内置 `lanes` 轨道布局定义，支持主分支单轨对齐、共享节点跨轨合流与稳定拓扑推进':
    'Built-in `lanes` track layout supporting main-branch alignment, shared-node cross-lane merges, and stable topological progression',
  '创建携带布局与主题扩展配置的 Branch 分支图依赖提供者':
    'Create a Branch diagram dependency provider with layout and theme extension options',
  '可选的 Branch 与 Lane 扩展配置，默认为空对象':
    'Optional Branch and Lane extension options; defaults to empty object',
  '声明了 Overlay、Flex 与 Legend 依赖的提供者': 'Provider declaring Overlay, Flex, and Legend dependencies',
  '创建包含 Branch 分支图及其全部布局与图例传递依赖的完整提供者贡献':
    'Create the complete provider contribution for Branch diagram and all transitive layout and legend dependencies',
  '可直接传入场景编译器的 `CoreProviderContribution`': '`CoreProviderContribution` ready for the scene compiler',
  '声明一条可供 `BranchDiagramDefinitionOptions.branchLayouts` 注册的 Branch 布局定义':
    'Declare a Branch layout definition registrable via `BranchDiagramDefinitionOptions.branchLayouts`',
  'Branch 布局定义': 'Branch layout definition',
  '原样返回传入的定义对象，用于提供类型推断与约束检查':
    'Returns the passed definition unchanged for type inference and constraint checking',
  '可 JSON 序列化的 Branch 布局目录条目，供外部工具查询可用布局':
    'JSON-serializable Branch layout catalog entry for external tools querying available layouts',
  布局注册名称: 'Registered layout name',
  是否为当前默认布局: 'Whether this layout is the active default',
  '从当前生效的 Branch 布局注册表生成可 JSON 序列化的布局目录，供外部工具查询可用布局':
    'Build a JSON-serializable layout catalog from the active Branch layout registry for external tools',
  '自定义布局列表与默认布局名称；省略时列出内置布局并标记 `lanes` 为默认':
    'Custom layout list and default layout name; omits to list built-in layouts with `lanes` marked default',
  '按内置优先、自定义在后的顺序排列的布局目录条目数组':
    'Layout catalog entries ordered with built-in layouts first followed by custom layouts',
  布局名称冲突或默认布局未注册时抛出对应错误码:
    'Throws with the corresponding error code on duplicate layout names or an unregistered default layout',
};

const missing = new Set<string>();

/** 翻译源码说明，保持代码字面量不变 */
export const translateBranchApiReference = (source: string): string => {
  const text = source.replace(/\r/g, '');
  if (!/[\u3400-\u9fff]/u.test(text)) return text;
  if (translations[text] !== undefined) return translations[text];

  missing.add(text);

  return text;
};

/** 缺译时阻止写入英文产物 */
export const assertBranchApiReferenceTranslated = (): void => {
  if (missing.size) throw new Error(`Branch API translations missing:\n${JSON.stringify([...missing])}`);
};
