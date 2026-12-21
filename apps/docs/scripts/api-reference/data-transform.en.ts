const translations: Partial<Record<string, string>> = {
  'true 使用默认事件配置，对象自定义配置；false 或省略时不记录，不隐式建立行来源':
    'true uses default event options, an object customizes them, and false or omission disables recording without implicitly assigning row sources',
  'true 使用默认事件配置，对象自定义配置；false 或省略时不追加记录':
    'true uses default event options, an object customizes them, and false or omission disables new recording',
  '为尚无来源的输入建立零基索引，默认关闭；已有来源始终保留':
    'Creates zero-based indices for inputs without provenance; disabled by default, and existing provenance is always retained',
  '同步行变换结果；来源保存在行上，事件单独返回':
    'Synchronous row transform result; provenance stays on rows and events are returned separately',
  显式启用事件记录时的本次运行: 'The current run when event recording is explicitly enabled',
  同步视图变换结果: 'Synchronous data-view transform result',
  完成变换后的完整视图: 'The complete transformed data view',
  '语义注册表、同步计算实现与可选来源/事件记录':
    'Semantic registries, synchronous implementations, and optional provenance or event recording',
  行数组及可选执行事件: 'Rows and optional execution events',
  完整数据视图及可选执行事件: 'Complete data view and optional execution events',
  'registry 擦除不同方法的参数泛型；调用前必须精确解析':
    'Erases method-specific parameter generics in the registry; parse exact parameters before calling',
  '精确参数 schema': 'Exact parameter schema',
  已解析参数的预测域校验: 'Prediction-domain validation for parsed parameters',
  异构拟合计算注册项: 'Heterogeneous regression implementation registration',
  唯一拟合语义身份: 'Unique regression Definition identity',
  精确解析后的拟合: 'Fits with precisely parsed parameters',
  '注册表内部使用的 selector 宽类型': 'Broad selector type used by the registry',
  'registry 需要存放不同 operation 泛型的 definition；真正调用前必须用对应 schema parse 收窄':
    'Stores definitions with different operation generics; parse with the matching schema before calling',
  '列出选择操作引用的输入字段；调用前须恢复对应 schema 的参数关联':
    'Lists input fields referenced by the selector; restore its schema-specific parameter association before calling',
  '调用选择回调前用于解析具体选择参数的 schema': 'Schema used to parse exact selector parameters before selection',
  '异构 selector 计算注册项': 'Heterogeneous selector implementation registration',
  唯一语义身份: 'Unique Definition identity',
  已解析参数的计算: 'Computes with parsed parameters',
  '注册表内部使用的 reducer 宽类型': 'Broad reducer type used by the registry',
  '列出归约引用的输入字段；调用前须恢复对应 schema 的参数关联':
    'Lists input fields referenced by the reducer; restore its schema-specific parameter association before calling',
  声明归约产生的完整字段集合及其类型: 'Declares all output fields and their types',
  '调用计算回调前用于解析具体归约参数的 schema': 'Schema used to parse exact reducer parameters before computation',
  '异构 reducer 计算注册项': 'Heterogeneous reducer implementation registration',
  同步拟合入口限定结果类型: 'Restricts regression results to synchronous models',
  '不返回 Promise 的拟合': 'Fits without returning a Promise',
  同步选择入口限定结果类型: 'Restricts selector results to synchronous selections',
  '不返回 Promise 的计算': 'Computes without returning a Promise',
  同步统计入口限定结果类型: 'Restricts reducer results to synchronous records',
  '同步入口只接受不会返回 Promise 的计算实现': 'Accepts only implementations that do not return Promises',
  '同步计算，不探测或启动异步任务': 'Computes synchronously without probing or starting asynchronous work',
  '本次 registry 中相同的语义 Definition': 'The identical Definition registered for this request',
  'registry 内部使用的宽类型': 'Broad type used by the registry',
  完整统计依赖: 'Complete computation dependencies',
  '内部宽类型占位；真正调用前必须用该 definition.schema 解析 operation':
    'Broad callback placeholder; parse the operation with definition.schema before calling',
  '内部宽类型占位；真正调用前必须用该definition.schema解析operation':
    'Broad callback placeholder; parse the operation with definition.schema before calling',
  允许上层宿主闭合调度该Definition的固定描述: 'Fixed description allowing hosts to schedule this Definition',
  '不同 definition 的 schema 泛型不同，registry 只关心能从中提取 kind 并执行 parse':
    'Definitions have different schema generics; the registry only extracts kind and parses operations',
  解析完成后的领域不变量: 'Domain invariants checked after parsing',
  异构实现注册表中的计算入口: 'Computation entry in a heterogeneous implementation registry',
  精确解析后才能调用的计算入口: 'Computation entry callable only after exact parsing',
  '同步便捷入口的明确计算能力，不能注册 Promise 回调':
    'Explicit synchronous implementations; Promise callbacks cannot be registered',
  '来源、统计语义与当前计算上下文': 'Provenance helpers, computation definitions, and current execution context',
  '本次唯一的语义 registry': 'The unique Definition registry for this request',
  显式同步拟合实现: 'Explicit synchronous regression implementations',
  显式同步选择实现: 'Explicit synchronous selector implementations',
  显式同步统计实现: 'Explicit synchronous reducer implementations',
  '显式同步 transform 实现': 'Explicit synchronous transform implementations',
  同步完整视图与事件记录: 'Synchronous data-view result and execution events',
  完成变换后的数据视图: 'The transformed data view',
  本次变换执行产生的事件记录: 'Execution events produced by this transform request',
  同步来源执行选项: 'Synchronous execution options with lineage',
  '控制变换事件记录的启用方式、预算与接收器': 'Controls transform-event recording, budgets, and the event sink',
  同步行执行的事件记录: 'Synchronous row result and execution events',
  完成变换后的数据行: 'The transformed rows',
  '宿主数据引用的真实 runtime 输入': 'Actual runtime input for a host data reference',
  '原生数据源句柄类型，关联数据绑定与执行器支持的源': 'Native source-handle type shared by bindings and the executor',
  '区分直接行数据、已完成结果与原生源绑定': 'Distinguishes direct rows, completed results, and native source bindings',
  直接提供的规范数据行: 'Normalized rows provided directly',
  已完成的数据变换结果及字段模型: 'Completed transform result and field model',
  交由相应执行器解释的原生数据源句柄: 'Native source handle interpreted by the corresponding executor',
  '引擎句柄、行数据和函数均不进入 JSON IR': 'Engine handles, rows, and functions stay outside JSON IR',
  变换的精确统计依赖及本次请求的语义身份: 'Exact computation dependency and its Definition identity for this request',
  与操作匹配的语义定义: 'Definition matching the operation',
  该依赖的精确操作声明: 'The exact operation declaration for this dependency',
  '区分归约、行选择与拟合依赖': 'Distinguishes reducer, selector, and regression dependencies',
  预检失败的可定位诊断: 'Locatable diagnostic for a preparation failure',
  稳定诊断分类: 'Stable diagnostic category',
  失败原因: 'Reason for the failure',
  '零基声明下标；源级失败可省略': 'Zero-based declaration index; may be omitted for source-level failures',
  可用的参数或依赖位置: 'Available parameter or dependency location',
  一个真实输入的单次执行权: 'Single-use execution bound to an actual input',
  '第一次调用即消耗；等待、成功、失败或取消后均不可再次调用':
    'Consumed on the first call; cannot be called again while pending or after success, failure, or cancellation',
  '有作用域的执行器默认值与本地/外部计算实现': 'Scoped executor defaults and local or external implementations',
  最低优先级的执行配置: 'Execution configuration with the lowest precedence',
  按唯一名称引用的外部入口: 'External providers referenced by unique names',
  '明确授权的规范源物化；只在全部预检完成后调用':
    'Explicit normalized-source materialization, called only after all preparation checks succeed',
  显式本地拟合计算: 'Explicit local regression implementations',
  显式本地选择计算: 'Explicit local selector implementations',
  显式本地统计计算: 'Explicit local reducer implementations',
  '显式本地 transform 计算': 'Explicit local transform implementations',
  整次请求固定的来源与事件保留要求: 'Provenance and event-retention requirements fixed for the request',
  '可选事件开关、采样预算与 sink': 'Optional event switches, sampling budgets, and sink',
  各阶段是否必须保留本次输入已有的真实来源: 'Whether each stage must preserve provenance already present on its input',
  模型预检与实际计算绑定分离的执行器: 'Executor separating model preparation from binding actual inputs',
  '固定全部阶段选择；bind/execute 不重新路由': 'Fixes all stage choices; bind and execute do not route again',
  '按模型及真实源能力匹配，不计算或搬运行数据':
    'Matches field models and source capabilities without computing or transferring rows',
  '返回当前参数、统计依赖、输入形态与来源要求的支持结果':
    'Reports support for the current parameters, dependencies, input shape, and provenance requirements',
  '模型预检输入；下游结果尚未生成时不需提供假 rows':
    'Model-only preparation input; downstream results do not require fabricated rows',
  当前阶段预期可见的字段模型: 'Expected field model visible to the current stage',
  区分原生源预检与下游结果模型预检: 'Distinguishes native-source preparation from downstream-result model preparation',
  '用于查询执行能力的原生源句柄，不在预检中读取行':
    'Native source handle used to query capabilities without reading rows',
  '当前数据处理阶段的逻辑字段定义集合，描述字段而不包含记录值':
    'Logical field definitions for the current stage, without record values',
  transform输出字段的运行时类型描述: 'Runtime type descriptor for a transform output field',
  operation输出的逻辑字段名: 'Logical output field name',
  '固定字段类型，或复用当前DataView中另一个字段的类型':
    'Fixed field type or a type inherited from an existing DataView field',
  transform对字段类型图的完整影响: 'Complete effect of a transform on the field model',
  保留当前字段类型图并增加或覆盖outputs: 'Preserves the current field model and adds or overwrites outputs',
  operation产生的已类型化字段: 'Typed fields produced by the operation',
  operation之后仍存在的全部已类型化字段: 'All typed fields present after the operation',
  丢弃当前字段类型图并由fields完整重建: 'Discards the current field model and rebuilds it from fields',
  '本请求固定的模型计划，可绑定尚未生成的不同分区':
    'Fixed model plan that can bind partitions whose rows are not yet available',
  '把固定模型计划绑定到一个实际输入，创建单次执行权':
    'Binds an actual input to the fixed plan and creates a single-use execution',
  完整模型计划准备成功或不支持的判别值: 'Discriminates successful preparation from unsupported plans',
  模型计划无法完成时的可定位诊断: 'Locatable diagnostics explaining why the plan cannot be prepared',
  '具名外部入口；注册本身不启用外部模式': 'Named external provider; registration alone does not enable external mode',
  执行配置中引用的唯一名称: 'Unique name referenced by execution configuration',
  '本次执行器的能力 provider': 'Capability provider for this executor',
  '单次调用的宿主配置；不改变执行器默认值': 'Host options for one request; executor defaults remain unchanged',
  宿主根执行配置: 'Host-level execution configuration',
  事件记录要求: 'Execution-event recording requirements',
  请求保留本次输入真实来源: 'Requests preservation of existing input provenance',
  请求取消信号: 'Request cancellation signal',
  不依赖行数据的语义解析结果: 'Semantic resolution without row data',
  第一阶段输入模型: 'Input field model for the first stage',
  固定声明顺序的阶段: 'Stages in fixed declaration order',
  解析时使用的语义定义集合: 'Definition registries used during semantic resolution',
  '拟合语义 registry': 'Regression Definition registry',
  '选择语义 registry': 'Selector Definition registry',
  '统计语义 registry': 'Reducer Definition registry',
  '内置与用户 Definition 的唯一注册表': 'Unique registry of built-in and custom transform Definitions',
  '实际计算结果；事件历史不替代行级 provenance':
    'Actual computation result; event history does not replace row-level provenance',
  实际执行事件: 'Actual execution events',
  实际输出字段及类型证据: 'Actual output fields and type evidence',
  '规范值行及可选 runtime 来源标记': 'Normalized rows with optional runtime provenance markers',
  Definition声明的闭合调度描述: 'Fixed scheduling description declared by a Definition',
  '当前Definition允许的mapping binding类别': 'Mapping-binding category allowed by this Definition',
  operation对行和字段结构的影响: 'Effect of the operation on rows and fields',
  固定调度阶段: 'Fixed scheduling phase',
  按声明顺序解析的单个变换阶段: 'One transform stage resolved in declaration order',
  此声明的稀疏配置: 'Sparse execution configuration for this declaration',
  当前阶段的唯一语义身份: 'Unique Definition identity for the current stage',
  全部间接计算依赖: 'All indirect computation dependencies',
  '精确 schema 解析后的参数': 'Operation parameters parsed by the exact schema',
  当前阶段的完整预期输出模型: 'Complete expected output field model for this stage',
  '引用相同语义 Definition 的阶段计算入口': 'Stage implementation referencing the identical Definition',
  '经过 adapter 明确适配的语义身份': 'Definition identity explicitly adapted by the provider',
  '消费本次实际输入，不重新查询原始 source': 'Consumes this actual input without querying the original source again',
  '实际阶段输入；原生源仅用于第一阶段': 'Actual stage input; native sources are accepted only by the first stage',
  区分首阶段原生源和前一阶段计算结果: 'Distinguishes the first-stage source from the previous stage result',
  输入源已确定的字段模型: 'Known field model of the input source',
  只供首阶段消费的原生数据源句柄: 'Native source handle consumed only by the first stage',
  '前一阶段实际生成的数据行、模型及来源记录':
    'Rows, model, and provenance records actually produced by the previous stage',
  支持声明与能力查询异常分离: 'Separates unsupported declarations from capability-query exceptions',
  通过能力预检的具体阶段计算入口: 'Concrete stage implementation selected during preparation',
  当前阶段是否可由该执行入口支持: 'Whether this provider supports the current stage',
  无法支持当前阶段的可定位原因: 'Locatable reasons the stage is unsupported',
  'annotate 单行 selector 配置（至多一个代表行的回填规则）':
    'Single-row annotation selector producing at most one representative row',
  '标注变换（统计回填，保行数）': 'Annotation transform preserving row count',
  '分箱变换（连续分箱，改行数）': 'Continuous binning transform changing row count',
  '内置 transform operation（排序、汇总、选行、标注、堆叠、分箱、归一化、区间派生、关系、抖动、密度与拟合）':
    'Built-in operations for sorting, summarizing, selecting, annotating, stacking, binning, normalizing, deriving intervals, relating, jittering, density, and regression',
  'density 带宽策略（Silverman 默认或显式正数带宽）':
    'Density bandwidth strategy: Silverman by default or an explicit positive bandwidth',
  'density 变换（一维 KDE 采样，改行数）': 'One-dimensional KDE sampling transform changing row count',
  '区间派生变换（单行派生区间，保行数）': 'Per-row interval derivation preserving row count',
  'relate 端点投影（每组选择 source / target 行并映射字段）':
    'Relation endpoint selection and field projection for each group',
  '抖点变换（确定性位置抖动，保行数）': 'Deterministic positional jitter preserving row count',
  '归一化变换（组内百分比归一化，保行数）': 'Within-group normalization preserving row count',
  'selector 排序规则（代表行选择前的稳定排序规则）': 'Stable ordering rules used before representative-row selection',
  'outside-quantile-band selector operation（分位区间外原始行选择）': 'Selects original rows outside a quantile band',
  '配对度量（从 source / target 行派生差值等字段）':
    'Measures derived from selected source and target rows, such as differences',
  'quantile-band reducer operation（参数化分位区间规约）': 'Parameterized quantile-band reducer operation',
  'reducer metrics 列表': 'List of reducer metrics',
  'reducer operation（统计规约子算子）': 'Statistical reducer operation',
  '关系变换（从数据动态派生 relation rows）': 'Relation transform deriving relation rows from data',
  'row selector operation（代表行选择子算子）': 'Representative-row selector operation',
  '选择变换（选择代表原始行，可能改行数）': 'Representative-row selection that may change row count',
  'smooth 变换（回归趋势线采样，改行数）': 'Regression trend sampling transform changing row count',
  '排序变换（稳定排序，保行数）': 'Stable sorting transform preserving row count',
  '堆叠变换（跨行累积区间，保行数）': 'Cross-row cumulative interval transform preserving row count',
  '汇总变换（分组统计，改行数）': 'Grouped summarization transform changing row count',
  'transform operation（内置 ∪ 外部注册 kind 开放配置）':
    'Built-in operation or an open configuration for a registered custom kind',
  内置与外部拟合共享的运行时契约: 'Runtime Definition shared by built-in and custom regression methods',
  '拟合方法 schema 接受的原始声明类型': 'Source declaration type accepted by the regression schema',
  'schema 解析后传给拟合及范围校验回调的参数类型，默认与输入声明一致':
    'Parsed parameters passed to fitting and extent validation; defaults to the source declaration type',
  '精确参数 schema，kind 必须是非空字面量': 'Exact parameter schema with a nonempty literal kind',
  方法专有预测域约束: 'Method-specific prediction-domain constraints',
  拟合的独立计算实现: 'Independent regression implementation',
  '拟合回调返回的模型或模型 Promise 类型': 'Model or Promise of a model returned by fitting',
  同一方法的唯一语义身份: 'Unique Definition identity for the same regression method',
  '拟合规范有限观测，返回预测模型': 'Fits normalized finite observations and returns a prediction model',
  '拟合模型；仅用于运行时预测': 'Fitted model used only for runtime prediction',
  '在数据空间预测 y': 'Predicts y in data space',
  有限数值观测: 'Finite numeric observation',
  自变量: 'Independent variable',
  因变量: 'Dependent variable',
  '一次精确解析后的拟合入口，不进入 IR': 'Regression entry with parameters parsed once; excluded from IR',
  '拟合当前组，返回已包装异常与非有限值诊断的模型':
    'Fits the current group and returns a model with wrapped errors and nonfinite-prediction diagnostics',
  校验当前预测域: 'Validates the current prediction extent',
  'row selector 的单行选择结果': 'One selected row',
  '可选一基排名；`select.rankAs` 会把它写进输出行': 'Optional one-based rank written to output rows by select.rankAs',
  '被 selector 选中的原始行': 'Original row selected by the selector',
  'row selector 运行时定义': 'Runtime row-selector Definition',
  '自定义 selector 供 `select` 与明确声明支持它的宿主 transform（如 Plot `relate`）复用；Data `annotate` 只接受内置单行 selector 子集。定义对象不进入 JSON IR':
    'Custom selectors are available to select and transforms that explicitly support them, such as relate. annotate accepts only the built-in single-row subset. Definitions stay outside JSON IR',
  '行选择 schema 接受的原始声明类型': 'Source declaration type accepted by the selector schema',
  'schema 解析后用于字段分析和选择的参数类型': 'Parsed parameters used for field analysis and selection',
  '该 selector 消费的源字段名；参与 data.model strict 校验':
    'Input field names used for strict data-model reference checks',
  "完整 selector operation schema；必须含非空 z.literal('kind') 供注册表提取注册键":
    'Full selector schema with a nonempty literal kind used as the registry key',
  'selector 的独立计算实现': 'Independent selector implementation',
  '计算定义 schema 接受的原始声明类型': 'Source declaration type accepted by the computation Definition schema',
  'schema 解析后传给计算回调的参数类型': 'Parsed parameters passed to the computation callback',
  '选择回调返回的行选择数组或其 Promise 类型': 'Array of row selections or its Promise returned by selection',
  唯一选择语义身份: 'Unique selector Definition identity',
  选择本组原始行及一基排名: 'Selects original rows in this group with optional one-based ranks',
  '统计 reducer 运行时定义': 'Runtime statistical reducer Definition',
  '定义对象只存在于运行时，不进入 JSON IR；IR 只保存 `{ kind, ...config }` 形态的 IRDataReducerOperation':
    'Definitions exist only at runtime; IRDataReducerOperation stores a JSON declaration shaped as { kind, ...config }',
  '统计归约 schema 接受的原始声明类型': 'Source declaration type accepted by the reducer schema',
  'schema 解析后用于字段分析和计算的归约参数类型': 'Parsed parameters used for field analysis and reduction',
  '该 reducer 消费的源字段名；参与 data.model strict 校验':
    'Input field names used for strict data-model reference checks',
  '完整输出字段；非标量或没有类型证据时省略 descriptor.type':
    'Complete output fields; omit descriptor.type for non-scalar outputs or absent type evidence',
  "完整 reducer operation schema；必须含非空 z.literal('kind') 供注册表提取注册键":
    'Full reducer schema with a nonempty literal kind used as the registry key',
  'reducer 的独立计算；参数由同一语义 schema 解析':
    'Independent reducer computation using parameters parsed by the identical Definition schema',
  '归约回调返回的数据行或其 Promise 类型': 'Record or its Promise returned by reduction',
  唯一统计语义身份: 'Unique reducer Definition identity',
  规约当前组并返回声明字段: 'Reduces this group and returns declared fields',
  'transform apply 上下文': 'Transform computation context',
  '自定义 transform 用它读取 / 写入数据来源标记：保行数 transform 通常透传行对象即可保留 sourceIndex；\n  改行数 transform 若输出行代表一组源行，必须用 groupProvenance 给输出行挂 sourceIndices，避免 locator / datum meta 丢失组级来源；\n  生成行没有源行时可自然降级':
    'Custom transforms use these helpers to read and write provenance. Row-preserving transforms can usually pass through row objects to retain sourceIndex. Outputs representing groups of input rows must use groupProvenance to attach sourceIndices. Generated rows without source rows may have no provenance',
  '给一个改行数输出行打组级源序标记；成员行无标记时原样返回':
    'Attaches group provenance to an output row; returns it unchanged when member rows have no markers',
  'data lineage recorder；缺省时不记录 transform / reducer / selector 事件':
    'Lineage recorder; transform, reducer, and selector events are not recorded when omitted',
  '读单行源序标记；未开启 provenance 或行未打标记时返回 undefined':
    'Reads a single-row source index; returns undefined when provenance is disabled or the row is unmarked',
  '读组级源序标记；bin / summarize 或自定义改行数 transform 输出行可能携带':
    'Reads group source indices that may be carried by bin, summarize, or custom row-changing outputs',
  本次同步拟合实现: 'Synchronous regression implementations for this request',
  '当前运行的拟合方法 registry': 'Regression Definition registry for the current run',
  本次同步选择实现: 'Synchronous selector implementations for this request',
  'row selector registry；缺省时使用内置 selector': 'Selector Definition registry; built-ins are used when omitted',
  本次同步统计实现: 'Synchronous reducer implementations for this request',
  '统计 reducer registry；缺省时使用内置 reducer': 'Reducer Definition registry; built-ins are used when omitted',
  '本次明确注册的同步 transform 计算实现': 'Explicit synchronous transform implementations registered for this request',
  数据变换的运行时定义: 'Runtime transform Definition',
  'definition 是运行时对象，不进入 JSON IR；IR 只保存 `{ kind, params }` 形态的 IRDataTransform':
    'Definitions stay outside JSON IR; IRDataTransform stores only { kind, params }',
  'schema 校验后用于字段分析、依赖声明和执行的数据变换类型':
    'Schema-validated operation type used for field analysis, dependencies, and execution',
  '当前 operation 的全部精确统计依赖': 'All exact computation dependencies of the current operation',
  '该 transform 消费的源字段名；参与 data.model strict 校验':
    'Input field names used for strict data-model reference checks',
  '完整字段影响；没有类型证据的输出只声明字段名':
    'Complete field-model effect; outputs without type evidence declare names only',
  "完整 transform operation schema；必须含非空 z.literal('kind') 供 registry 提取注册键":
    'Full transform schema with a nonempty literal kind used as the registry key',
  模型和参数的领域不变量: 'Domain invariants involving the model and parameters',
  '变换作者提供参数 schema，完整操作 schema 由统一工厂组装':
    'Author-supplied parameter schema assembled into a complete operation schema',
  变换操作的固定注册名称: 'Fixed registered transform kind',
  '参数对象的输入与解析契约，决定回调中 params 的类型':
    'Parameter input and parsed-output contract determining the callback params type',
  变换注册名称: 'Registered transform kind',
  '具体参数的持久化契约，保留默认值及跨字段约束':
    'Serializable parameter contract preserving defaults and cross-field constraints',
  '引用唯一语义 Definition 的独立计算实现': 'Independent implementation referencing one Definition identity',
  '变换计算返回的数据行数组或其 Promise 类型': 'Row array or its Promise returned by transform computation',
  '计算规范行，不修改声明': 'Computes normalized rows without modifying the declaration',
  计算遵守的语义身份: 'Definition identity governing this computation',
  '不读取行、不计算统计量的语义上下文': 'Semantic context without reading rows or computing statistics',
  当前阶段的完整字段模型: 'Complete field model of the current stage',
  内置同步拟合计算集合: 'Built-in synchronous regression implementations',
  '内置拟合均遵守同一 Definition 契约': 'Built-in regressions follow the same Definition contract',
  '内置同步计算集合；与语义 registry 分离':
    'Built-in synchronous implementations, separate from the Definition registry',
  '内置 row selector 定义集合；内置与自定义 selector 共享同一 registry 分派流程':
    'Built-in selectors using the same registry dispatch as custom selectors',
  '内置统计 reducer 定义集合；内置与自定义 reducer 共享同一 registry 分派流程':
    'Built-in reducers using the same registry dispatch as custom reducers',
  '按 kind 索引的内置 transform definition': 'Built-in transform Definitions indexed by kind',
  '主要供诊断与测试确认内置覆盖；自定义 definition 不写入此表，而是在每次 lowering 时合并':
    'Useful for inspecting built-in coverage; custom Definitions are merged per consuming request and are not stored here',
  '内置 transform definition 列表；内置 transform 与自定义 transform 共享同一 registry 分派流程':
    'Built-in transforms using the same registry dispatch as custom transforms',
  'transform operation kind 关键字': 'Built-in transform operation kinds',
  '数据变换 operation 的判别字段；schema、provider definition 与 registry 诊断共用这些稳定取值':
    'Stable operation discriminators shared by schemas, Definitions, and registry diagnostics',
  '读取 numeric field 的内置统计 reducer operation kind 子集': 'Subset of built-in reducers reading numeric fields',
  '按现有顺序或显式排序取行的 row selector operation kind 子集':
    'Subset of selectors using current order or explicit ordering',
  '按数值字段取极值的 row selector operation kind 子集': 'Subset of selectors choosing numeric extrema',
  '内置统计 reducer operation kind 关键字': 'Built-in reducer operation kinds',
  '内置拟合方法提示；实际可用方法由当前 registry 决定':
    'Built-in regression names; availability is determined by the current registry',
  '内置 row selector operation kind 关键字': 'Built-in selector operation kinds',
  '按排序名次取行的 row selector operation kind 子集': 'Subset of selectors choosing rows by rank',
  'data 排序方向关键字': 'Data sort directions',
  transform调度允许绑定的结构类别: 'Structural binding categories allowed by transform scheduling',
  transform调度对行和字段结构的闭合影响: 'Effects of transform scheduling on rows and fields',
  transform的闭合调度阶段: 'Transform scheduling phases',
  '内置来源 helper；计算与语义上下文独立':
    'Built-in provenance helpers, separate from computation and semantic contexts',
  'density 带宽策略类型': 'Density bandwidth strategies',
  'jitter 作用轴': 'Axes affected by jitter',
  归一化结果的数值基准: 'Numeric scale of normalization results',
  配对度量操作类型: 'Pair-measure operation kinds',
  '统计 reducer operation 保留 kind 集合；供 external 开放配置排除内置判别串':
    'Reserved reducer kinds excluded from open custom configurations',
  'row selector operation 保留 kind 集合；供 external 开放配置排除内置判别串':
    'Reserved selector kinds excluded from open custom configurations',
  'transform operation 保留 kind 集合；供 external 开放配置排除内置判别串':
    'Reserved transform kinds excluded from open custom configurations',
  'row selector 平局处理策略': 'Row-selector tie strategies',
  'stack baseline offset 策略': 'Stack baseline offset strategies',
  '同步行数据便捷入口；全计划预检后只执行一次':
    'Synchronous row entry that prepares the whole plan before a single execution',
  已规范化的输入行数组: 'Normalized input rows',
  '按顺序执行的变换操作；省略时为空列表': 'Transform operations in execution order; omitted means an empty list',
  '语义注册表与同步计算实现；省略时使用内置计算':
    'Definition registries and synchronous implementations; omitted uses built-in computation',
  计算后的行数组: 'Computed rows',
  '语义解析、计算或结果校验失败': 'Semantic resolution, computation, or result validation fails',
  '按声明顺序同步推进规范 DataView': 'Advances a normalized DataView synchronously in declaration order',
  已规范化的输入数据视图: 'Normalized input data view',
  计算后的完整数据视图: 'Computed complete data view',
  一次同步执行并返回实际来源事件: 'Runs synchronously and returns execution events',
  计算后的完整数据视图与执行事件: 'Computed complete data view and execution events',
  行数据同步来源便捷入口: 'Synchronous row entry with lineage',
  计算后的行数组与执行事件: 'Computed rows and execution events',
  '从唯一语义模型投影派生字段，供宿主 strict 引用检查':
    'Projects derived fields from the semantic model for strict host reference checks',
  待分析的变换操作: 'Transform operation to analyze',
  接收输入字段名的收集器: 'Collector receiving input field names',
  '接收派生字段名的集合，会就地更新': 'Set receiving derived field names; updated in place',
  '变换定义注册表；省略时使用内置定义': 'Transform Definition registry; omitted uses built-in Definitions',
  '统计定义与可选输入模型；省略时使用空模型':
    'Computation Definitions and optional input model; omitted uses an empty model',
  '变换未注册、参数解析或字段语义回调失败':
    'The transform is unregistered, parameters fail to parse, or a field-semantics callback fails',
  '创建有作用域的执行策略；所有支持检查完成后才绑定并计算':
    'Creates a scoped executor that prepares all support checks before binding and computation',
  '原生数据源句柄类型，关联数据绑定与执行器支持的源；默认 never 表示不接入原生源':
    'Native source-handle type shared by bindings and the executor; never by default means no native source integration',
  '执行默认值、本地实现和具名外接 Provider；省略时使用内置计算':
    'Execution defaults, local implementations, and named external providers; omitted uses built-in computation',
  '可预检、绑定并执行固定阶段计划的执行器': 'Executor that prepares, binds, and executes a fixed stage plan',
  'Provider 名称重复或计算实现重复注册': 'Provider names or computation registrations are duplicated',
  '组合变换判别字段与参数契约，内置及扩展共享同一严格外壳':
    'Combines the discriminator and parameters in a strict operation object shared by built-in and custom transforms',
  参数对象的输入与解析契约: 'Parameter input and parsed-output contract',
  完整操作的固定名称: 'Fixed kind of the complete operation',
  '参数对象的 schema，保留其默认值与校验约束':
    'Parameter-object schema preserving its defaults and validation constraints',
  '包含 kind 和必填 params 的严格对象 schema': 'Strict object schema with kind and required params',
  '保留 schema 与回调的参数推断': 'Preserves parameter inference between the schema and callbacks',
  '具备精确参数关联的定义或实现；不会自动注册':
    'Definition or implementation with exact parameter associations; does not register it',
  '原样返回传入对象，保留泛型关联': 'Returns the supplied object unchanged, preserving generic associations',
  '保留 schema 与拟合参数关联': 'Preserves associations between the regression schema and fitting parameters',
  '定义一个 row selector': 'Defines a row selector',
  '保留 schema 与输入字段声明之间的泛型关联；内置与自定义 selector 都经同一 registry 入口解析':
    'Preserves schema-to-field associations; built-in and custom selectors use the same registry',
  '该入口是 typed identity：在保持定义对象原样的同时，为后续运行时校验、默认值归一或泛型收敛预留稳定 contract hook':
    'Typed identity returning the original Definition and preserving generic inference',
  '保留 selector 定义与解析参数关联': 'Preserves selector Definition and parsed-parameter associations',
  '定义一个统计 reducer': 'Defines a statistical reducer',
  '保留 schema、输入字段与完整输出声明之间的泛型关联；内置与自定义 reducer 都经同一 registry 入口解析':
    'Preserves schema, input-field, and output-field associations; built-in and custom reducers use the same registry',
  '保留 schema 输入、解析参数与计算回调的关联':
    'Preserves associations between schema inputs, parsed parameters, and computation callbacks',
  '组装变换定义，保留判别名称、参数解析结果与语义回调之间的关联':
    'Assembles a transform Definition preserving kind, parsed parameters, and semantic callback associations',
  '名称、参数 schema 与字段语义；不会自动注册':
    'Kind, parameter schema, and field semantics; does not register the Definition',
  '由统一工厂组装完整操作 schema 的语义定义':
    'Definition whose complete operation schema is assembled by the shared factory',
  保留语义定义与实际计算参数之间的泛型关联: 'Preserves associations between a Definition and computation parameters',
  将实际输入投影为无行数据的能力描述: 'Projects actual inputs into row-free capability descriptors',
  实际源输入或计算结果: 'Actual source input or computation result',
  '保留源句柄或结果模型的预检描述，不读取或复制行数据':
    'Preparation descriptor preserving the source handle or result model without reading or copying rows',
  '统一异步入口；准备不支持时不计算，绑定后的执行只消费一次':
    'Asynchronous entry that does not compute unsupported plans and executes each binding only once',
  本次实际源输入或已计算结果: 'Actual source input or completed result for this request',
  不读取行数据的语义解析结果: 'Semantic resolution without reading rows',
  承担能力预检与计算的执行器: 'Executor responsible for capability preparation and computation',
  '本次执行覆盖、来源要求与取消信号；省略时不追加请求配置':
    'Request overrides, provenance requirements, and cancellation signal; omitted adds no request configuration',
  '所有阶段完成并校验后的结果 Promise': 'Promise of the validated result after all stages complete',
  '预检不支持、输入不匹配、计算或结果校验失败，或请求被取消；Promise 会拒绝':
    'Preparation is unsupported, input mismatches, computation or validation fails, or cancellation occurs; the Promise rejects',
  '从 Definition 提取唯一注册键': 'Extracts a unique registry key from a Definition',
  '注册定义的对象 schema，kind 必须是非空字符串字面量':
    'Registered object schema whose kind must be a nonempty string literal',
  'kind 字面量的字符串值': 'String value of the kind literal',
  'schema 不是对象或 kind 不是有效字面量': 'The schema is not an object or kind is not a valid literal',
  '从统计子算子定义 schema 中提取注册键': 'Extracts the registry key from a computation-operator Definition schema',
  'reducer 与 row selector 都以 `kind` 作为 registry discriminator；schema 必须把它声明成非空字面量':
    'Reducers and row selectors use kind as their registry discriminator; the schema must declare a nonempty literal',
  '从 transform definition schema 中提取 registry key': 'Extracts the registry key from a transform Definition schema',
  "definition schema 必须是包含 `kind: z.literal('<transform-kind>')` 的 ZodObject；该 literal 值就是 registry 唯一键":
    "The Definition schema must be a ZodObject with kind: z.literal('<transform-kind>'); that literal is the unique registry key",
  '接入规范结果的完整模型；空行仍保留未定字段与分类顺序':
    'Ingests a normalized result model; empty rows retain unresolved fields and category ordering',
  用于核对最终字段模型的语义计划: 'Semantic plan used to check the final field model',
  含规范值行和完整字段模型的计算结果: 'Computation result containing normalized rows and a complete field model',
  '使用结果行与字段模型创建的数据视图，空行仍保留模型':
    'Data view created from result rows and model, retaining the model for empty rows',
  结果模型或已确定类型的字段值不符合预期:
    'The result model or values of fields with known types do not match expectations',
  '分别继承 mode/external，完整继承后才补 builtin 默认':
    'Inherits mode and external independently, applying builtin only after inheritance',
  '执行器默认配置；省略时没有这一层覆盖': 'Executor defaults; omitted adds no override at this level',
  '宿主根配置，优先于执行器默认值': 'Host configuration overriding executor defaults',
  '单条声明配置，优先于宿主根配置': 'Declaration configuration overriding host configuration',
  '分别继承 mode 与 external 的配置；mode 最终缺省为 builtin':
    'Configuration with mode and external inherited independently; mode ultimately defaults to builtin',
  '从唯一 outputModel 推进完整字段模型': 'Advances the complete field model using the outputModel declaration',
  当前完整字段模型: 'Current complete field model',
  本阶段保留或替换字段的语义声明: 'Semantic declaration preserving or replacing fields in this stage',
  '推进后的完整字段模型，不修改输入数组': 'Advanced complete field model without modifying the input array',
  输出字段重复或类型继承引用不存在的输入字段:
    'Output fields are duplicated or type inheritance references a missing input field',
  '公开纯语义入口，按精确 schema 一次解析并逐阶段推进模型':
    'Resolves operations once with their exact schemas and advances models stage by stage without row computation',
  按执行顺序排列的变换声明: 'Transform declarations in execution order',
  首阶段可见的完整字段模型: 'Complete field model visible to the first stage',
  '请求内的语义注册表；省略时使用内置定义': 'Request Definition registries; omitted uses built-in Definitions',
  '包含全部阶段、精确操作与预期输出模型的计划，不计算行数据':
    'Plan containing every stage, parsed operation, and expected output model without computing rows',
  '变换未注册、参数无效、输入字段缺失或语义回调失败':
    'A transform is unregistered, parameters are invalid, input fields are missing, or a semantic callback fails',
  '精确解析一次方法参数，返回可供多个分组消费的拟合入口':
    'Parses method parameters once and returns a regression entry reusable across groups',
  拟合方法与参数: 'Regression method and parameters',
  '拟合语义定义；省略时使用内置定义': 'Regression Definition registry; omitted uses built-in Definitions',
  '同步拟合实现；省略时按语义注册表建立内置实现映射':
    'Synchronous regression implementations; omitted creates the built-in map using the Definition registry',
  '参数只解析一次、可用于多个分组的拟合入口': 'Regression entry with parameters parsed once, reusable across groups',
  '方法未注册或参数解析失败；返回入口在计算失败时也会抛出':
    'The method is unregistered or parsing fails; calls to the returned entry may also fail',
  注册独立拟合计算: 'Registers independent regression implementations',
  '自定义拟合实现类型，默认限定同步模型结果':
    'Custom regression implementation type; defaults to synchronous model results',
  '已注册的语义定义；省略时使用内置定义注册表': 'Registered Definitions; omitted uses the built-in Definition registry',
  '自定义计算实现；省略时仅注册内置实现': 'Custom implementations; omitted registers built-in implementations only',
  '名称到计算实现的映射，保留同步与异步结果类型':
    'Name-to-implementation map preserving synchronous and asynchronous result types',
  '实现重复、对应定义未注册或 Definition 对象身份不一致':
    'Implementations are duplicated, a corresponding Definition is unregistered, or Definition object identities differ',
  '建立本次运行的拟合 registry，重复键明确失败': 'Creates a regression registry, rejecting duplicate keys',
  '自定义语义定义；省略时仅注册内置定义': 'Custom Definitions; omitted registers built-in Definitions only',
  每次调用独立创建的名称到定义映射: 'Fresh name-to-Definition map created for each call',
  '注册名称重复或定义的 kind 不符合要求': 'Registration names are duplicated or a Definition kind is invalid',
  注册独立选择计算: 'Registers independent selector implementations',
  '自定义行选择实现类型，默认限定同步选择结果':
    'Custom selector implementation type; defaults to synchronous selection results',
  '合并内置与自定义 row selector 定义，并集中检查 kind 冲突':
    'Merges built-in and custom selector Definitions, rejecting kind conflicts',
  '注册独立统计计算，不以 kind 猜测语义等价': 'Registers independent reducer implementations by Definition identity',
  '自定义归约实现类型，默认限定同步数据行结果':
    'Custom reducer implementation type; defaults to synchronous record results',
  '合并内置与自定义统计 reducer 定义，并集中检查 kind 冲突':
    'Merges built-in and custom reducer Definitions, rejecting kind conflicts',
  '独立计算 registry；内置和自定义引用同一语义身份':
    'Independent implementation registry sharing Definition identities across built-ins and custom implementations',
  '自定义变换实现类型，默认限定同步数据行数组结果':
    'Custom transform implementation type; defaults to synchronous row-array results',
  '解析 transform registry': 'Resolves the transform Definition registry',
  '内置 transform 总是先注册；用户自定义 definition 不能覆盖内置 kind，也不能彼此重复':
    'Built-ins are registered first; custom Definitions cannot override built-in kinds or duplicate one another',
  '方法 schema 接受的声明类型': 'Declaration type accepted by the method schema',
  精确解析后的参数类型: 'Precisely parsed parameter type',
  原始因变量空间中的样本内拟合优度: 'In-sample goodness of fit in the original response space',
  同一批观测的均方误差: 'Mean squared error on the same observations',
  '决定系数；常量响应时未定义': 'Coefficient of determination; undefined for constant responses',
  '在原始观测位置评价模型，不使用绘制采样点或丢弃观测':
    'Evaluates predictions at original observations without using drawing samples or dropping observations',
  '回归注册表保存的参数类型擦除定义，调用前须先经自身 `schema` 校验':
    'Parameter-erased regression definition stored in a registry; validate with its `schema` before invocation',
  校验预测区间是否满足当前回归方法的定义域约束:
    'Validates whether the prediction extent satisfies the domain constraints of this regression method',
  回归方法唯一注册键: 'Unique registration key of the regression method',
  '精确参数校验 Schema': 'Exact parameter validation schema',
  回归实现注册表保存的参数擦除条目: 'Parameter-erased entry stored in a regression implementation registry',
  对应的回归语义定义身份: 'Corresponding regression semantic definition identity',
  注册表存放异构行选择器定义时使用的擦除类型:
    'Erased type used when storing heterogeneous row selector definitions in a registry',
  '调用 `inputFields` 前必须先用对应 `schema` 解析参数':
    'Parameters must be parsed with the matching `schema` before calling `inputFields`',
  '列出选择器读取的输入字段；调用前须用 `schema` 解析参数':
    'Lists input fields read by the selector; parse parameters with `schema` before calling',
  选择器操作唯一注册键: 'Unique registration key of the selector operation',
  '用于解析具体选择器参数的 schema': 'Schema used to parse concrete selector parameters',
  注册表存放异构行选择器实现时使用的类型:
    'Type used when storing heterogeneous row selector implementations in a registry',
  '`select` 回调的返回类型，默认允许同步或异步':
    'Return type of the `select` callback; allows synchronous or asynchronous results by default',
  关联的行选择器语义定义: 'Associated row selector semantic definition',
  对已解析参数执行行选择: 'Executes row selection with parsed parameters',
  注册表存放异构统计归约定义时使用的擦除类型:
    'Erased type used when storing heterogeneous statistics reducer definitions in a registry',
  '调用 `inputFields` 或 `outputs` 前必须先用对应 `schema` 解析参数':
    'Parameters must be parsed with the matching `schema` before calling `inputFields` or `outputs`',
  '列出归约读取的输入字段；调用前须用 `schema` 解析参数':
    'Lists input fields read by the reducer; parse parameters with `schema` before calling',
  归约操作唯一注册键: 'Unique registration key of the reducer operation',
  '声明归约产出的全部字段及其类型；调用前须用 `schema` 解析参数':
    'Declares all output fields and their types produced by the reducer; parse parameters with `schema` before calling',
  '用于解析具体归约参数的 schema': 'Schema used to parse concrete reducer parameters',
  注册表存放异构统计归约实现时使用的类型:
    'Type used when storing heterogeneous statistics reducer implementations in a registry',
  '`reduce` 回调的返回类型，默认允许同步或异步':
    'Return type of the `reduce` callback; allows synchronous or asynchronous results by default',
  关联的统计归约语义定义: 'Associated statistics reducer semantic definition',
  对已解析参数执行归约计算: 'Executes reduction computation with parsed parameters',
  仅允许同步返回的行选择器计算实现: 'Row selector implementation restricted to synchronous returns',
  仅允许同步返回的统计归约计算实现: 'Statistics reducer implementation restricted to synchronous returns',
  仅允许同步返回的数据变换计算实现: 'Data transform implementation restricted to synchronous returns',
  对已解析参数执行变换计算: 'Executes transform computation with parsed parameters',
  关联的变换语义定义: 'Associated transform semantic definition',
  注册表存放异构变换定义时使用的擦除类型:
    'Erased type used when storing heterogeneous transform definitions in a registry',
  '调用语义回调前必须先用对应 `schema` 解析操作参数':
    'Operation parameters must be parsed with the matching `schema` before calling semantic callbacks',
  '校验字段模型与参数的领域约束；调用前须用 `schema` 解析参数':
    'Validates domain constraints between the field model and parameters; parse parameters with `schema` before calling',
  '声明读取的输入字段；调用前须用 `schema` 解析参数':
    'Declares input fields read by the transform; parse parameters with `schema` before calling',
  变换操作的唯一注册名称: 'Unique registration name of the transform operation',
  '声明使用的子算子；调用前须用 `schema` 解析参数':
    'Declares child operators used by the transform; parse parameters with `schema` before calling',
  '声明对字段模型的完整影响；调用前须用 `schema` 解析参数':
    'Declares the complete effect on the field model; parse parameters with `schema` before calling',
  '可选调度元信息，供上层宿主自动排序变换阶段':
    'Optional scheduling metadata used by upstream hosts to order transform stages automatically',
  '用于解析变换参数的完整 schema': 'Complete schema used to parse transform parameters',
  注册表存放异构变换计算实现时使用的类型:
    'Type used when storing heterogeneous transform implementations in a registry',
  '`apply` 回调的返回类型，默认允许同步或异步':
    'Return type of the `apply` callback; allows synchronous or asynchronous results by default',
  '同步执行数据变换时传入的选项，仅接受同步计算实现':
    'Options passed when applying data transforms synchronously; accepts synchronous implementations only',
  '额外的溯源、统计注册表与计算上下文覆盖项':
    'Additional provenance, operator registry, and execution context overrides',
  '为 `true` 时使用默认血缘配置，传对象时自定义配置；为 `false` 或省略时不记录执行事件':
    'Uses default lineage options when `true`, custom options when an object, and disables event recording when `false` or omitted',
  '传 `true` 使用默认配置，传对象自定义记录。省略或传 `false` 时不主动记录新事件，已有历史仍可随结果返回':
    'Pass `true` for defaults or an object to customize recording. Omitting this option or passing `false` disables new recording but can leave existing history in the result.',
  '为尚未带来源标记的输入行建立零基索引；已有来源标记始终保留':
    'Assigns zero-based indices to input rows without provenance; existing provenance is always preserved',
  本次变换使用的语义注册表: 'Semantic definition registry used for this transform run',
  显式注册的同步回归拟合实现列表: 'Explicitly registered synchronous regression implementations',
  显式注册的同步行选择实现列表: 'Explicitly registered synchronous row selector implementations',
  显式注册的同步统计归约实现列表: 'Explicitly registered synchronous statistics reducer implementations',
  显式注册的同步变换实现列表: 'Explicitly registered synchronous transform implementations',
  '同步行变换结果，数据行上保留来源标记，血缘事件单独返回':
    'Synchronous row transform result; rows retain provenance tags while lineage events are returned separately',
  '显式启用 `lineage` 时记录的本次运行事件':
    'Execution events recorded for this run when `lineage` is explicitly enabled',
  完成全部变换后的数据行数组: 'Array of data rows after all transforms complete',
  同步数据视图变换结果: 'Synchronous data view transform result',
  完成全部变换后的完整数据视图: 'Complete data view after all transforms complete',
  宿主向运行时注入的单个命名数据集输入: 'Single named dataset input injected by a host at runtime',
  直接行数据输入判别值: 'Discriminator for direct row-array input',
  规范数据行数组: 'Array of normalized data rows',
  上游计算结果输入判别值: 'Discriminator for upstream transform result input',
  原生数据源句柄输入判别值: 'Discriminator for native data-source handle input',
  交由对应执行器解析的原生数据源句柄: 'Native data-source handle interpreted by the corresponding executor',
  数据集名称到运行时数据输入的映射表: 'Map from dataset names to runtime data inputs',
  '仅在运行时向宿主注入行数据、已完成结果或原生源句柄，不进入 JSON IR':
    'Injects rows, completed results, or native source handles into the host at runtime only; never enters JSON IR',
  能力预检失败时的结构化诊断条目: 'Structured diagnostic entry emitted when capability preflight fails',
  诊断分类码: 'Diagnostic category code',
  失败原因说明: 'Explanation of the failure reason',
  '出错变换阶段在声明数组中的零基下标；源级失败时省略':
    'Zero-based index of the failing transform stage in the declaration array; omitted for source-level failures',
  可定位的参数或算子路径: 'Locatable parameter or operator path',
  绑定到具体输入的单次执行句柄: 'Single-use execution handle bound to a concrete input',
  '首次调用即消耗执行权。若此时已取消，或重复调用，同步抛错。启动后的计算失败通过 Promise 拒绝报告':
    'The first call consumes the handle. An already aborted signal or a repeated call throws synchronously. Computation failures after startup reject the promise.',
  '创建数据变换执行器时的默认策略与本地/外部实现配置':
    'Default execution policy and local/external implementation options when creating a data transform executor',
  最低优先级的默认执行策略: 'Lowest-precedence default execution policy',
  按唯一名称引用的外部执行提供者列表: 'External execution providers referenced by unique name',
  '原生源由首个本地阶段直接读取或变换链为空时，必须提供此回调。缺少时预检返回 `NO_MATERIALIZER`，通过后仅在执行时物化':
    'Required when the first stage reads a native source locally or a native source has no stages. Without it preflight returns `NO_MATERIALIZER`. Materialization runs only during execution.',
  额外注册的本地回归拟合实现: 'Additional local regression implementations',
  额外注册的本地行选择实现: 'Additional local row selector implementations',
  额外注册的本地统计归约实现: 'Additional local statistics reducer implementations',
  额外注册的本地变换计算实现: 'Additional local transform implementations',
  整次执行请求固定的溯源与血缘记录要求: 'Provenance and lineage recording requirements fixed for the entire request',
  '可选血缘记录开关、采样预算与事件接收器': 'Optional lineage options, sampling budget, and event sink',
  各阶段是否须保留输入行已有的来源标记:
    'Whether each stage must preserve provenance tags already present on input rows',
  将能力预检与实际计算分离的数据变换执行器:
    'Data transform executor separating capability preflight from actual computation',
  '完成各阶段能力预检并固定实现路由；后续 `bind` 与 `execute` 严格按该计划运行':
    'Completes capability preflight for all stages and fixes implementation routing; subsequent `bind` and `execute` follow this plan strictly',
  外部计算引擎的能力匹配提供者: 'Capability-matching provider for an external computation engine',
  '预检不读取行数据。支持时实现必须引用 `stage.definition` 本身。仅带非空诊断的 `unsupported` 允许混合模式尝试本地实现。未注册、查询异常、空诊断或定义引用不符会使预检拒绝':
    'Preflight reads no rows. A supported implementation must reference `stage.definition` itself. Only `unsupported` with nonempty diagnostics allows hybrid mode to try local execution. Missing registration, query errors, empty diagnostics or a definition mismatch reject preflight.',
  '根据阶段参数、子算子、输入形态与来源要求返回支持判定结果':
    'Returns a support decision based on stage parameters, child operators, input shape, and provenance requirements',
  '能力预检阶段使用的输入描述（仅携带源句柄或字段模型，不含实际行数据）':
    'Input descriptor used during capability preflight (carries only a source handle or field model, without actual rows)',
  原生数据源预检判别值: 'Discriminator for native source preflight',
  当前阶段可见的字段模型: 'Field model visible to the current stage',
  用于查询外部执行能力的原生源句柄: 'Native source handle used to query external execution capabilities',
  下游结果模型预检判别值: 'Discriminator for downstream result-model preflight',
  变换阶段解析出的子算子及本次请求的语义身份:
    'Resolved child operator of a transform stage and its semantic identity for this request',
  命中的回归方法语义定义: 'Matched regression method semantic definition',
  命中的统计归约语义定义: 'Matched statistical reducer semantic definition',
  命中的行选择语义定义: 'Matched row selector semantic definition',
  '经 Schema 精确解析后的回归方法声明': 'Regression method declaration precisely parsed by its schema',
  '经 Schema 精确解析后的归约操作声明': 'Reducer operation declaration precisely parsed by its schema',
  '经 Schema 精确解析后的行选择操作声明': 'Row selector operation declaration precisely parsed by its schema',
  按声明顺序排列的子回归算子列表: 'Child regression operators ordered by declaration',
  数据变换算子类别: 'Data transform operator category',
  该算子的精确操作声明: 'Exact operation declaration of this operator',
  '区分归约、行选择与拟合算子': 'Distinguishes reducer, selector, and regression operators',
  单个变换输出字段的运行时类型描述: 'Runtime type descriptor for a single transform output field',
  产出的逻辑字段名: 'Logical output field name',
  '固定测量类型，或声明继承当前视图中另一个已有字段的类型':
    'Fixed measurement type, or a reference inheriting the type of another existing field in the current view',
  变换操作对当前字段模型的完整影响: 'Complete effect of a transform operation on the current field model',
  '保留当前字段模型，并新增或覆盖 `outputs` 列出的字段':
    'Preserves the current field model and adds or overwrites fields listed in `outputs`',
  本次变换新增或覆盖的字段列表: 'List of fields added or overwritten by this transform',
  变换完成后保留的全部字段列表: 'Complete list of fields retained after the transform completes',
  '丢弃原有字段模型，按 `fields` 完整重建输出字段集合':
    'Discards the previous field model and rebuilds the output field set from `fields`',
  '预检完成后可重复绑定的阶段计划。每次绑定都要满足输入种类、源句柄、模型和来源要求':
    'Reusable plan after preflight. Each binding must satisfy the input kind, source identity, model and provenance requirements.',
  '绑定成功后返回单次执行句柄。取消、输入种类或原生源句柄不符、模型或来源不匹配、结果行值非法时同步抛错':
    'Returns a single-use handle. Cancellation, a different input kind or native source handle, incompatible model or provenance, or invalid result values throw synchronously.',
  '表示全部阶段预检通过、可绑定执行': 'Indicates all stages passed preflight and are ready to bind and execute',
  预检失败的可定位诊断列表: 'List of locatable diagnostics explaining preflight failure',
  表示存在无法承接的阶段: 'Indicates at least one stage cannot be handled',
  具名外部执行提供者注册项: 'Named registration entry for an external execution provider',
  '仅完成注册映射，不会自动启用外部执行模式；需配合 `IRDataExecution` 使用':
    'Registers the provider mapping only without enabling external mode automatically; use with `IRDataExecution`',
  '执行配置 `dataExecution.external` 中引用的唯一名称': 'Unique name referenced by `dataExecution.external`',
  负责能力预检与阶段计算的外部提供者: 'External provider responsible for capability preflight and stage execution',
  单次变换执行请求的覆盖选项: 'Override options for a single transform execution request',
  本次请求的根执行策略覆写: 'Root execution policy override for this request',
  '要求保留已有行来源，不会给未标记的行编号。`executeDataTransforms` 自动识别输入结果的已有标记':
    'Requests preservation of existing row provenance without numbering untagged rows. `executeDataTransforms` detects existing tags on input results.',
  用于中止本次预检与计算的取消信号: 'Cancellation signal used to abort this preflight and execution',
  语义解析阶段使用的注册表集合: 'Collection of registries used during semantic resolution',
  回归方法语义定义注册表: 'Regression method semantic definition registry',
  行选择器语义定义注册表: 'Row selector semantic definition registry',
  统计归约语义定义注册表: 'Statistics reducer semantic definition registry',
  内置与自定义数据变换定义的注册表: 'Registry of built-in and custom data transform definitions',
  一次数据变换执行的输出结果: 'Output result of a data transform execution',
  输入保留的历史事件及本次执行保留的新增事件: 'Retained input history and new events retained during this execution.',
  输出数据对应的字段模型与类型信息: 'Field model and type metadata for the output data',
  '规范化后的数据行，可携带运行时来源标记': 'Normalized data rows, which may carry runtime provenance tags',
  '变换定义声明的固定调度元信息，供上层宿主自动编排顺序':
    'Fixed scheduling metadata declared by a transform definition for automatic ordering by upstream hosts',
  允许的绑定类别: 'Allowed binding class',
  对行结构与字段集合的影响类别: 'Effect category on row structure and field set',
  所属调度阶段: 'Scheduling phase',
  当前阶段声明的全部解析后子算子: 'All resolved child operators declared by the current stage',
  通过预检并绑定至特定语义定义的单阶段计算入口:
    'Single-stage execution entry that passed preflight and is bound to a specific semantic definition',
  该实现所对应的变换语义定义身份: 'Transform semantic definition identity corresponding to this implementation',
  执行本阶段变换并返回带有完整字段模型的结果:
    'Executes this stage transform and returns a result with a complete field model',
  单个变换阶段的能力支持判定结果: 'Capability support decision for a single transform stage',
  '明确区分“支持/不支持”与能力查询过程中的运行时异常':
    'Clearly distinguishes supported/unsupported outcomes from runtime exceptions during capability queries',
  通过预检的阶段计算入口: 'Stage computation entry that passed preflight',
  表示该阶段可由对应实现承接: 'Indicates this stage can be handled by the returned implementation',
  '不支持的原因，必须提供至少一条可定位的诊断': 'At least one diagnostic identifying why the stage is unsupported.',
  表示该阶段无法由当前入口承接: 'Indicates this stage cannot be handled by the current entry',
  '当前数据处理阶段的逻辑字段列表，描述字段名、类型与分类顺序，不包含具体行数据':
    'Logical field list for the current processing stage, describing field names, types, and category ordering without row values',
  '变换阶段接收的实际数据输入；原生数据源句柄仅用于首阶段':
    'Actual data input received by a transform stage; native source handles are used only for the first stage',
  首阶段原生数据源输入判别值: 'Discriminator for first-stage native data-source input',
  仅在首阶段消费的原生数据源句柄: 'Native data-source handle consumed only by the first stage',
  上游阶段计算结果输入判别值: 'Discriminator for upstream stage result input',
  '上一阶段产出的数据行、字段模型及血缘记录': 'Rows, field model, and lineage produced by the previous stage',
  '调用 `defineDataTransform` 时传入的变换作者配置':
    'Transform authoring configuration passed to `defineDataTransform`',
  '只需提供 `kind` 与参数 `paramsSchema`，完整 `{ kind, params }` schema 会由统一工厂自动组装':
    'Provide only `kind` and `paramsSchema`; the complete `{ kind, params }` schema is assembled automatically by the shared factory',
  '参数对象的输入与解析契约，决定回调中 `params` 的类型':
    'Input and parsed contract of the parameter object, determining the type of `params` in callbacks',
  '变换参数的持久化 schema，可包含默认值及跨字段约束':
    'Serializable schema for transform parameters, which may include defaults and cross-field constraints',
  '数据变换执行策略配置 IR': 'Data transform execution policy configuration IR',
  '数据变换操作声明 IR，包含内置变换与自定义注册变换':
    'Data transform operation declaration IR, covering built-in and custom registered transforms',
  '带可选执行策略的数据变换声明 IR': 'Data transform declaration IR with optional execution policy',
  '可序列化的回归拟合方法声明 IR': 'Serializable regression fitting method declaration IR',
  内置与自定义回归方法共用的语义定义契约:
    'Shared semantic definition contract for built-in and custom regression methods',
  回归方法的唯一注册名称: 'Unique registration name of the regression method',
  校验预测区间是否满足方法专有定义域约束:
    'Validates whether the prediction extent satisfies method-specific domain constraints',
  '回归方法唯一注册键，须与 `schema` 声明的 `kind` 字面量一致':
    'Unique registration key of the regression method; must match the literal `kind` declared by `schema`',
  '精确参数 Schema，输入须满足 JSON 契约且 `kind` 字段与定义一致':
    'Exact parameter schema whose input must satisfy the JSON contract and match the definition `kind`',
  '当前分组最终采用的预测区间 `[min, max]`': 'Final prediction interval `[min, max]` used for the current group',
  单组回归拟合请求的附加选项: 'Additional options for a single-group regression fitting request',
  'Schema 解析后的参数类型': 'Parameter type parsed by the schema',
  运行时回归拟合模型: 'Runtime fitted regression model',
  '根据自变量 `x` 预测数据空间中的因变量值': 'Predicts the dependent variable in data space for independent value `x`',
  单条有限数值回归观测点: 'Single finite numeric regression observation pair',
  自变量值: 'Independent variable value',
  因变量值: 'Dependent variable value',
  经精确解析与实现绑定后的单次回归拟合句柄:
    'Reusable regression fitting handle produced after exact parsing and implementation binding',
  校验预测区间是否合法: 'Validates whether the prediction extent is valid',
  '拟合单组观测数据，返回包装异常与非有限值检查后的模型':
    'Fits a single group of observations and returns a model wrapped with error and finite-prediction checks',
  行选择器的单条选中结果: 'Single selected result from a row selector',
  '可选的一基排名；`select` 变换配置 `rankAs` 时会写入输出行':
    'Optional one-based rank written to output rows when `select` configures `rankAs`',
  被选中的原始数据行: 'Selected original data row',
  行选择器的运行时定义: 'Runtime semantic definition of a row selector',
  '可用于 `select` 变换及显式支持的宿主变换；`annotate` 变换仅支持内置单行选择器子集。定义对象仅在运行时注册，不进入 JSON IR':
    'Usable in `select` and explicitly supported host transforms; `annotate` supports only the built-in single-row selector subset. Definitions are registered at runtime only and do not enter JSON IR',
  'schema 解析后用于字段分析与选择的参数类型': 'Schema-parsed parameter type used for field analysis and selection',
  行选择器的唯一注册名称: 'Unique registration name of the row selector',
  '声明该选择器读取的源字段名，参与严格模型校验':
    'Declares source field names read by this selector for strict model validation',
  '选择器操作唯一注册键，须与 `schema` 声明的 `kind` 字面量一致':
    'Unique registration key of the selector operation; must match the literal `kind` declared by `schema`',
  '选择器操作 schema，输入必须满足 JSON 契约且包含与 `kind` 一致的字面量判别字段':
    'Selector operation schema whose input must satisfy the JSON contract and include a literal `kind` matching the definition',
  行选择器的计算实现: 'Computation implementation of a row selector',
  'schema 解析后传给 `select` 的参数类型': 'Schema-parsed parameter type passed to `select`',
  '选中结果数组或其 Promise 类型': 'Array of selected results or a Promise resolving to it',
  从当前分组候选行中筛选出目标行及可选一基排名:
    'Selects target rows and optional one-based ranks from candidate rows in the current group',
  统计归约算子的运行时定义: 'Runtime semantic definition of a statistics reducer operator',
  '声明归约参数校验、依赖的输入字段与输出字段模型；定义对象仅在运行时注册使用，JSON IR 中只保存 `IRDataReducerOperation`':
    'Declares reducer parameter validation, input fields, and output field models; registered at runtime only, while JSON IR stores `IRDataReducerOperation`',
  'schema 解析后用于字段分析与计算的归约参数类型':
    'Schema-parsed reducer parameter type used for field analysis and computation',
  归约操作的唯一注册名称: 'Unique registration name of the reducer operation',
  '声明该归约读取的源字段名，参与严格模型校验':
    'Declares source field names read by this reducer for strict model validation',
  '归约操作唯一注册键，须与 `schema` 声明的 `kind` 字面量一致':
    'Unique registration key of the reducer operation; must match the literal `kind` declared by `schema`',
  '声明该归约产出的全部输出字段及其类型；无确定类型或非标量输出可省略 `type`':
    'Declares all output fields and types produced by this reducer; `type` may be omitted for untyped or non-scalar outputs',
  '归约操作 schema，输入必须满足 JSON 契约且包含与 `kind` 一致的字面量判别字段':
    'Reducer operation schema whose input must satisfy the JSON contract and include a literal `kind` matching the definition',
  统计归约算子的计算实现: 'Computation implementation of a statistics reducer operator',
  'schema 解析后传给 `reduce` 的参数类型': 'Schema-parsed parameter type passed to `reduce`',
  '归约结果记录或其 Promise 类型': 'Reduced record or a Promise resolving to it',
  '对当前分组的数据行执行归约，返回包含声明输出字段的记录':
    'Reduces rows of the current group and returns a record containing the declared output fields',
  变换计算函数可访问的运行时上下文: 'Runtime context accessible to transform computation functions',
  '提供行级/组级来源标记的读写方法，以及本次运行的算子注册表与血缘记录器。保行数变换通常浅拷贝行对象即可保留内部行级来源标记；改行数变换若一条输出行对应多条源行，应通过 `groupProvenance` 挂载组级来源':
    'Provides row/group provenance helpers alongside operator registries and the lineage recorder for this run. Row-preserving transforms typically shallow-copy rows to preserve internal row-level provenance markers; row-changing transforms should attach group provenance via `groupProvenance` when an output row aggregates multiple source rows',
  '为改行数变换的输出行挂载组级来源下标；成员行均无标记时原样返回':
    'Attaches group-level provenance indices to an output row of a row-changing transform; returns unchanged if no member row is tagged',
  '数据血缘记录器；省略时不记录变换、归约或选择事件':
    'Data lineage recorder; when omitted, transform, reducer, and selector events are not recorded',
  '读取单行来源下标；未开启来源追踪或该行未打标记时返回 `undefined`':
    'Reads the single-row provenance index; returns `undefined` if provenance is disabled or the row is untagged',
  '读取组级来源下标集合；分箱、汇总或自定义改行数变换的输出行可能携带':
    'Reads group-level provenance indices that may be attached to output rows from bin, summarize, or custom row-changing transforms',
  本次运行的同步回归实现注册表: 'Synchronous regression implementation registry for this run',
  本次运行的回归方法定义注册表: 'Regression method definition registry for this run',
  本次运行的同步行选择器实现注册表: 'Synchronous row selector implementation registry for this run',
  '行选择器定义注册表；省略时使用内置选择器定义':
    'Row selector definition registry; defaults to built-in selector definitions when omitted',
  本次运行的同步统计归约实现注册表: 'Synchronous statistics reducer implementation registry for this run',
  '统计归约定义注册表；省略时使用内置归约定义':
    'Statistics reducer definition registry; defaults to built-in reducer definitions when omitted',
  本次运行的同步变换计算实现注册表: 'Synchronous transform implementation registry for this run',
  数据变换的运行时语义定义: 'Runtime semantic definition of a data transform',
  '描述参数校验、输入输出字段与子算子声明；定义对象仅在运行时注册使用，JSON IR 只保存 `{ kind, params }` 形态的 `IRDataTransform`':
    'Describes parameter validation, input/output fields, and child operators; registered at runtime only, while JSON IR stores `{ kind, params }` `IRDataTransform` values',
  'schema 校验后用于字段分析、子算子声明和执行的数据变换类型':
    'Schema-validated data transform type used for field analysis, child operator declarations, and execution',
  '校验字段模型与参数之间的领域约束，不满足时抛出 `RetikzDataError`':
    'Validates domain constraints between the field model and parameters, throwing `RetikzDataError` on violation',
  '声明该变换读取的输入字段名，参与严格模型校验':
    'Declares input field names read by this transform for strict model validation',
  '声明当前操作使用的归约、行选择或回归算子':
    'Declares reducer, selector, or regression operators used by the current operation',
  '声明该变换对字段模型的完整影响；无确定类型证据的输出可省略字段 `type`':
    'Declares the complete effect on the field model; output fields without type evidence may omit `type`',
  '完整变换操作 schema，由 `defineDataTransform` 按 `kind` 与 `paramsSchema` 组装':
    'Complete transform operation schema assembled by `defineDataTransform` from `kind` and `paramsSchema`',
  数据变换的独立计算实现: 'Independent computation implementation of a data transform',
  '对规范化数据行执行变换，不修改操作声明对象':
    'Applies the transform to normalized rows without mutating the operation declaration',
  '语义分析阶段使用的只读上下文，不读取行数据也不执行计算':
    'Read-only context used during semantic analysis without reading rows or executing computations',
  当前阶段可见的完整字段模型: 'Complete field model visible to the current stage',
  数据变换在调度时允许绑定的结构类别: 'Structural binding classes allowed when scheduling a data transform',
  数据变换对行结构与字段集合的影响类别: 'Categories describing how a data transform affects row structure and fields',
  数据变换的闭合调度阶段: 'Closed scheduling phases for data transforms',
  '内置默认变换上下文，提供行来源读取与分组溯源工具':
    'Built-in default transform context providing row provenance readers and group provenance helpers',
  按声明顺序同步对裸数据行数组执行一系列数据变换:
    'Synchronously applies a sequence of data transforms to a bare array of rows in declaration order',
  '未提供显式字段模型时先从输入行自动推导初始模型，执行完成后返回 `{ rows, lineage? }`':
    'Automatically infers an initial field model from input rows when no explicit model is supplied and returns `{ rows, lineage? }`',
  已规范化的输入数据行数组: 'Array of normalized input rows',
  '严格按给定 `view.model` 校验与推进变换链，返回保留最新字段模型的 `{ dataView, lineage? }`':
    'Validates and advances the transform chain strictly against `view.model`, returning `{ dataView, lineage? }` with the evolved field model',
  '按顺序执行的变换操作列表；省略时为空数组': 'Transform operations to execute in order; defaults to an empty array',
  '语义注册表、同步计算实现及可选的来源追踪与血缘配置':
    'Semantic registries, synchronous implementations, and optional provenance and lineage configuration',
  变换后的数据行数组及可选血缘事件记录: 'Transformed rows and optional lineage event records',
  '语义解析、缺少同步实现、计算失败或结果校验不通过':
    'Semantic resolution fails, a synchronous implementation is missing, computation throws, or result validation fails',
  '收集单个数据变换读取的输入字段与新产出的派生字段，供宿主执行严格字段校验':
    'Collects input fields read and derived fields produced by a single transform for strict host field validation',
  该变换读取的输入字段集合与新产出的派生字段集合:
    'Input fields read and newly derived fields produced by the transform',
  '创建数据变换执行器，将能力预检与实际数据计算分离':
    'Creates a data transform executor that separates capability preflight from actual data computation',
  '原生数据源句柄类型，关联数据绑定与执行器支持的源；默认 `never` 表示不接入原生源':
    'Native data-source handle type shared by bindings and executor; defaults to `never` when native sources are not used',
  '默认执行策略、本地计算实现与具名外部提供者；省略时仅使用内置本地计算':
    'Default execution policy, local implementations, and named external providers; uses built-in local execution when omitted',
  '可执行 `prepare` 预检并绑定执行的 `DataTransformExecutor`':
    '`DataTransformExecutor` supporting `prepare` preflight and bound execution',
  外部提供者名称重复或本地计算实现重复注册:
    'An external provider name is duplicated or a local implementation is registered more than once',
  '声明回归方法语义定义，保留 `kind`、Schema 与回调之间的参数类型推导':
    'Declares a regression semantic definition while preserving parameter type inference across `kind`, schema, and callbacks',
  回归方法语义定义: 'Regression method semantic definition',
  原样返回传入的定义对象: 'Returns the given definition unchanged',
  '声明具备同步拟合能力的回归计算实现，保留精确参数类型关联':
    'Declares a regression implementation with synchronous fitting capability while preserving exact parameter typing',
  '包含同步 `fit` 入口的回归实现': 'Regression implementation providing a synchronous `fit` entry',
  原样返回传入的实现对象: 'Returns the given implementation unchanged',
  '声明回归计算实现，保留异步或混合入口的精确参数类型关联':
    'Declares a regression implementation while preserving exact parameter typing for async or hybrid entries',
  回归计算实现: 'Regression computation implementation',
  '定义一个行选择器，保留 `kind`、schema 与输入字段声明之间的类型关联':
    'Defines a row selector while preserving type correlation across `kind`, schema, and input field declarations',
  '选择器定义对象；不会自动注册': 'Selector definition object; does not register automatically',
  '定义行选择器的计算实现，保留语义定义与 `select` 参数的类型关联':
    'Defines a row selector implementation while preserving type correlation between the definition and `select` parameters',
  '选择器计算实现；不会自动注册': 'Selector implementation; does not register automatically',
  '定义一个统计归约算子，保留 `kind`、schema、输入字段与输出声明之间的类型关联':
    'Defines a statistics reducer operator while preserving type correlation across `kind`, schema, input fields, and output declarations',
  '归约定义对象；不会自动注册': 'Reducer definition object; does not register automatically',
  '定义统计归约的计算实现，保留语义定义与 `reduce` 参数的类型关联':
    'Defines a statistics reducer implementation while preserving type correlation between the definition and `reduce` parameters',
  '归约计算实现；不会自动注册': 'Reducer implementation; does not register automatically',
  '组装数据变换语义定义，自动构建 `{ kind, params }` schema 并保留参数类型关联':
    'Assembles a data transform semantic definition, automatically building the `{ kind, params }` schema while preserving parameter typing',
  '名称、参数 schema 与字段语义回调；不会自动注册':
    'Name, parameter schema, and field-semantics callbacks; does not register automatically',
  '带完整操作 schema 的 `DataTransformDefinition`':
    '`DataTransformDefinition` with the assembled complete operation schema',
  '定义数据变换的计算实现，保留语义定义与 `apply` 参数之间的类型关联':
    'Defines a data transform implementation while preserving type correlation between the definition and `apply` parameters',
  '变换计算实现；不会自动注册': 'Transform implementation; does not register automatically',
  将实际阶段输入投影为仅含源句柄或字段模型的预检描述:
    'Projects a concrete stage input into a preflight descriptor containing only the source handle or field model',
  实际源输入或上游计算结果: 'Concrete source input or upstream computation result',
  '供 `prepare` 使用的预检输入描述': 'Preflight input descriptor for `prepare`',
  '⚡在原始观测点上评估回归模型的拟合优度：保持 Kahan 补偿求和精度，同时消除 4 份 `pairs.map` 中间数组分配':
    'Evaluates goodness of fit on the original observations using Kahan summation without allocating four intermediate `pairs.map` arrays',
  '原始 `(x, y)` 有限观测点列表，至少需要 2 个点': 'Original finite `(x, y)` observations; requires at least 2 points',
  待评估的回归预测模型: 'Regression prediction model to evaluate',
  '决定系数 `rSquared`（所有 `y` 恒相等时为 `null`）与均方误差 `meanSquaredError`':
    'Coefficient of determination `rSquared` (`null` when all `y` values are constant) and `meanSquaredError`',
  '观测点少于 2 个、模型预测抛错、返回非有限值或指标溢出':
    'Fewer than 2 observations, model prediction throws or returns a non-finite value, or metric computation overflows',
  '预检通过后绑定并执行一次。预检不支持时合并诊断消息，仅取首条的阶段下标。需要每条诊断的错误码与路径时，请直接调用 `executor.prepare`':
    'Binds and executes once after successful preflight. An unsupported result joins diagnostic messages and uses only the first stage index, if present. Call `executor.prepare` directly for individual codes and paths.',
  本次实际源输入或上游计算结果: 'Actual source input or upstream computation result for this request',
  语义解析完成的变换计划: 'Semantically resolved transform plan',
  承担能力预检与阶段计算的执行器: 'Executor responsible for capability preflight and stage computation',
  '本次请求的执行策略、溯源要求、血缘配置与取消信号':
    'Execution policy, provenance requirements, lineage configuration, and abort signal for this request',
  '所有阶段执行并校验完成后的结果 Promise': 'Promise resolving to the validated result after all stages complete',
  '预检不支持、输入不匹配、阶段计算失败、结果校验不通过或请求被取消时拒绝 Promise':
    'Rejects if preflight is unsupported, input mismatches, stage computation fails, result validation fails, or the request is aborted',
  '校验变换结果并构造 `DataView`；即使行数组为空仍保留完整字段模型与分类顺序':
    'Validates a transform result and constructs a `DataView`, preserving the complete field model and category ordering even for empty row arrays',
  用于核对最终输出模型的语义计划: 'Semantic plan used to verify the final output model',
  包含规范数据行与字段模型的计算结果: 'Computation result containing normalized rows and field model',
  '校验通过后构造的 `DataView`': '`DataView` constructed after validation succeeds',
  结果字段模型或值域与预期不符时抛出: 'Thrown when the result field model or value domains do not match expectations',
  '按从低到高的优先级依次合并执行策略中的 `mode` 与 `external` 字段，全部继承后再补默认 `builtin` 模式':
    'Merges `mode` and `external` from lowest to highest precedence and applies the default `builtin` mode after inheritance',
  '后传入的配置覆盖先传入的配置，常见顺序如执行器默认配置 → 宿主根配置 → 单条声明配置':
    'Later configs override earlier ones, typically ordered from executor defaults to host root config to per-declaration config',
  '按优先级从低到高排列的执行配置列表；`undefined` 项将被跳过':
    'Execution configs ordered from lowest to highest precedence; `undefined` entries are skipped',
  "合并后的执行配置，`mode` 最终缺省为 `'builtin'`": "Merged execution config where `mode` defaults to `'builtin'`",
  '根据单阶段的 `outputModel` 语义声明推进完整字段模型':
    'Advances the complete field model according to a single stage `outputModel` declaration',
  当前阶段输入的完整字段模型: 'Complete input field model for the current stage',
  推进后的新字段模型数组: 'New advanced field model array',
  输出字段重复或类型继承引用不存在的输入字段时抛出:
    'Thrown when output fields are duplicated or a type inheritance reference targets a missing input field',
  '解析并校验整条数据变换链的语义与字段模型演进，不执行行级计算':
    'Resolves and validates semantics and field-model progression across a transform chain without computing rows',
  按执行顺序排列的变换声明列表: 'Transform declarations ordered by execution',
  '请求级语义注册表；省略时使用内置定义': 'Request-level semantic registries; uses built-in definitions when omitted',
  '包含全部阶段、规范操作与预期输出模型的变换计划':
    'Transform plan containing all stages, normalized operations, and expected output models',
  '变换未注册、参数无效、输入字段缺失或语义校验失败时抛出':
    'Thrown when a transform is unregistered, parameters are invalid, input fields are missing, or semantic validation fails',
  '构建回归方法计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a regression implementation registry, validating each implementation matches a registered semantic definition',
  '自定义回归实现类型，默认限定为同步实现':
    'Custom regression implementation type; restricted to synchronous implementations by default',
  '已注册的回归语义定义映射；省略时使用 `resolveDataRegressionRegistry()`':
    'Registered regression definition map; defaults to `resolveDataRegressionRegistry()` when omitted',
  '自定义回归计算实现列表；省略时仅包含内置实现':
    'Custom regression implementations; includes built-in implementations only when omitted',
  '名称到计算实现的映射，保留同步或异步结果类型':
    'Map from kind to implementation, preserving synchronous or asynchronous result types',
  '实现重复注册、对应定义未注册，或关联的语义定义对象不一致':
    'An implementation is duplicated, its definition is unregistered, or the linked definition object differs',
  '构建回归方法定义注册表，合并内置与自定义定义并校验名称冲突':
    'Builds a regression definition registry, merging built-in and custom definitions while rejecting duplicate kinds',
  '自定义回归方法定义列表；省略时仅包含内置定义':
    'Custom regression definitions; includes built-in definitions only when omitted',
  方法名称重复时抛出: 'Thrown when regression method names collide',
  '构建行选择器计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a row selector implementation registry, validating each implementation matches a registered semantic definition',
  '自定义行选择器实现类型，默认限定为同步实现':
    'Custom row selector implementation type; restricted to synchronous implementations by default',
  '已注册的行选择器语义定义映射；省略时使用 `resolveDataSelectorRegistry()`':
    'Registered row selector definition map; defaults to `resolveDataSelectorRegistry()` when omitted',
  '自定义行选择器计算实现列表；省略时仅包含内置实现':
    'Custom row selector implementations; includes built-in implementations only when omitted',
  '构建行选择器定义注册表，合并内置与自定义定义并校验名称冲突':
    'Builds a row selector definition registry, merging built-in and custom definitions while rejecting duplicate kinds',
  '自定义行选择器定义列表；省略时仅包含内置定义':
    'Custom row selector definitions; includes built-in definitions only when omitted',
  选择器名称重复时抛出: 'Thrown when selector names collide',
  '构建统计归约计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a statistics reducer implementation registry, validating each implementation matches a registered semantic definition',
  '自定义归约实现类型，默认限定为同步实现':
    'Custom reducer implementation type; restricted to synchronous implementations by default',
  '已注册的统计归约语义定义映射；省略时使用 `resolveDataReducerRegistry()`':
    'Registered statistics reducer definition map; defaults to `resolveDataReducerRegistry()` when omitted',
  '自定义归约计算实现列表；省略时仅包含内置实现':
    'Custom reducer implementations; includes built-in implementations only when omitted',
  '构建统计归约定义注册表，合并内置与自定义定义并校验名称冲突':
    'Builds a statistics reducer definition registry, merging built-in and custom definitions while rejecting duplicate kinds',
  '自定义统计归约定义列表；省略时仅包含内置定义':
    'Custom statistics reducer definitions; includes built-in definitions only when omitted',
  归约名称重复时抛出: 'Thrown when reducer names collide',
  '构建数据变换计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a data transform implementation registry, validating each implementation matches a registered semantic definition',
  '自定义变换实现类型，默认限定为同步实现':
    'Custom transform implementation type; restricted to synchronous implementations by default',
  '已注册的变换语义定义映射；省略时使用 `resolveDataTransformRegistry()`':
    'Registered transform definition map; defaults to `resolveDataTransformRegistry()` when omitted',
  '自定义变换计算实现列表；省略时仅包含内置实现':
    'Custom transform implementations; includes built-in implementations only when omitted',
  '构建数据变换定义注册表，合并内置与自定义定义并校验名称冲突':
    'Builds a data transform definition registry, merging built-in and custom definitions while rejecting duplicate kinds',
  '自定义变换定义列表；省略时仅包含内置定义':
    'Custom transform definitions; includes built-in definitions only when omitted',
  变换名称重复时抛出: 'Thrown when transform names collide',
  '`fit` 回调的返回类型，默认允许同步或异步':
    'Return type of the `fit` callback; allows synchronous or asynchronous results by default',
  对已解析参数执行回归拟合: 'Executes regression fitting with parsed parameters',
  仅允许同步返回的回归计算实现: 'Regression computation implementation restricted to synchronous returns',
  'Schema 解析后传给预测域校验与拟合回调的参数类型':
    'Schema-parsed parameter type passed to extent validation and fitting callbacks',
  绑定指定回归语义定义的计算实现: 'Computation implementation bound to a regression semantic definition',
  'Schema 解析后传给 `fit` 的参数类型': 'Schema-parsed parameter type passed to `fit`',
  '拟合模型或其 Promise 类型': 'Fitted regression model or a Promise resolving to it',
  对单组有限数值观测点执行拟合并返回预测模型:
    'Fits a single group of finite numeric observations and returns a prediction model',
  经语义解析并绑定定义的单个回归算子: 'Single regression operator resolved semantically and bound to its definition',
  经语义解析并绑定定义的单个统计归约算子:
    'Single statistical reducer operator resolved semantically and bound to its definition',
  经语义解析并绑定定义的单个行选择算子:
    'Single row selector operator resolved semantically and bound to its definition',
  '声明回归计算实现，保留语义定义与 `fit` 参数的类型关联':
    'Declares a regression computation implementation while preserving type correlation between the definition and `fit` parameters',
  '回归计算实现；不会自动注册': 'Regression computation implementation; does not register automatically',
  '方法未注册、参数解析失败或缺少本地同步实现；返回入口在计算失败时也会抛出':
    'The method is unregistered, parameter parsing fails, or a local synchronous implementation is missing; the returned entry also throws on computation failure',
  算子语义定义注册表集合: 'Operator semantic definition registry collection',
  '统计归约语义定义注册表；省略时使用内置归约定义':
    'Statistical reducer semantic definition registry; built-in definitions are used when omitted',
  '行选择器语义定义注册表；省略时使用内置选择器定义':
    'Row selector semantic definition registry; built-in definitions are used when omitted',
  '回归方法语义定义注册表；省略时使用内置回归定义':
    'Regression method semantic definition registry; built-in definitions are used when omitted',
  数据变换与算子语义定义注册表集合: 'Transform and operator semantic definition registry collection',
  '数据变换语义定义注册表；省略时使用内置变换定义':
    'Data transform semantic definition registry; built-in definitions are used when omitted',
  数据变换运行时可访问的语义定义与同步计算实现注册表集合:
    'Semantic definition and synchronous implementation registries accessible during transform execution',
  本次运行使用的语义定义与同步计算实现注册表集合:
    'Semantic definition and synchronous implementation registries used for the current run',
  '本次变换使用的语义定义注册表集合（变换与三类算子）':
    'Semantic definition registries used for this transform run (transforms and all three operator kinds)',
  '统计归约、行选择与回归语义定义注册表集合': 'Reducer, row selector, and regression semantic definition registries',
  语义解析阶段使用的选项: 'Options used during semantic resolution',
  '算子语义定义注册表与可选输入模型；省略时使用内置定义与空模型':
    'Operator semantic definition registries and optional input model; defaults to built-in definitions and an empty model when omitted',
  '额外的溯源、`registries` 注册表与计算上下文覆盖项':
    'Additional provenance, `registries`, and computation context overrides',
  '请求级语义解析选项，通过 `registries` 注入自定义定义注册表；省略时使用内置定义':
    'Request-level semantic resolution options injecting custom definition registries via `registries`; defaults to built-in definitions when omitted',
  对已解析参数执行同步归约计算: 'Executes synchronous reduction with parsed parameters',
  对已解析参数执行同步回归拟合: 'Executes synchronous regression fitting with parsed parameters',
  对已解析参数执行同步行选择: 'Executes synchronous row selection with parsed parameters',
  统计归约算子的同步计算实现: 'Synchronous computation implementation of a statistical reducer operator',
  '对当前分组的数据行执行同步归约，返回包含声明输出字段的记录':
    'Synchronously reduces the current group rows and returns a record containing the declared output fields',
  绑定指定回归语义定义的同步计算实现:
    'Synchronous computation implementation bound to a regression semantic definition',
  对单组有限数值观测点执行同步拟合并返回预测模型:
    'Synchronously fits a single group of finite numeric observations and returns a prediction model',
  行选择器的同步计算实现: 'Synchronous computation implementation of a row selector',
  从当前分组候选行中同步筛选出目标行及可选一基排名:
    'Synchronously selects target rows and optional 1-based ranks from the candidate rows of the current group',
  '定义统计归约的同步计算实现，保留语义定义与 `reduce` 参数的类型关联':
    'Defines a synchronous statistical reducer implementation while preserving type correlation between the definition and `reduce` parameters',
  '声明回归同步计算实现，保留语义定义与 `fit` 参数的类型关联':
    'Declares a synchronous regression computation implementation while preserving type correlation between the definition and `fit` parameters',
  '定义行选择器的同步计算实现，保留语义定义与 `select` 参数的类型关联':
    'Defines a synchronous row selector implementation while preserving type correlation between the definition and `select` parameters',
  '构建统计归约同步计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a synchronous statistical reducer implementation registry and verifies a 1-to-1 match with registered semantic definitions',
  名称到同步计算实现的映射: 'Map from kind to synchronous computation implementation',
  '构建回归方法同步计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a synchronous regression implementation registry and verifies a 1-to-1 match with registered semantic definitions',
  '构建行选择器同步计算实现注册表，校验每个实现与已注册语义定义一一对应':
    'Builds a synchronous row selector implementation registry and verifies a 1-to-1 match with registered semantic definitions',
  '接入 `result` 时校验模型和已定类型的行值，移除上游行来源标记。接入 `source` 时仅检查模型声明，物化或外部阶段返回结果后才校验行值':
    'For `result`, checks the model and typed row values and strips upstream row tags. For `source`, checks only the model declaration until materialization or an external stage returns rows.',
  '规范结果（`result`）或原生数据源（`source`）输入绑定': 'Canonical `result` or native `source` input binding',
  '`source` 必须声明完整字段集合，`result` 可省略。按名称匹配字段，允许重排和补足未定类型。两者均禁止声明 `format`':
    'Declare the full field set for `source`. It is optional for `result`. Fields match by name and may be reordered or given previously unspecified types. Neither binding accepts `format`.',
  '可直接传给 `describeDataTransformInput` / `executeDataTransforms` 的阶段输入':
    'Stage input ready to pass to `describeDataTransformInput` or `executeDataTransforms`',
  '模型含源 `format`、`source` 缺少显式模型，或 `result` 与模型/值域不符时抛出':
    'The model declares source `format`, a `source` binding lacks an explicit model, or a `result` binding does not match its model or value domain',
  '自定义统计归约定义列表；省略时复用只读内置定义注册表':
    'Custom statistical reducer definitions; omits to reuse the cached readonly built-in registry',
  只读的名称到定义映射: 'Readonly map from kind to definition',
  '自定义回归方法定义列表；省略时复用只读内置定义注册表':
    'Custom regression definitions; omits to reuse the cached readonly built-in registry',
  '自定义行选择器定义列表；省略时复用只读内置定义注册表':
    'Custom row selector definitions; omits to reuse the cached readonly built-in registry',
  '自定义变换定义列表；省略时复用只读内置定义注册表':
    'Custom transform definitions; omits to reuse the cached readonly built-in registry',
  只读的名称到同步计算实现映射: 'Readonly map from kind to synchronous computation implementation',
  '只读的名称到计算实现映射，保留同步或异步结果类型':
    'Readonly map from kind to computation implementation preserving sync or async result type',
};
const missing = new Set<string>();

/** 校验并使用已审阅的英文译文 */
export const translateDataTransformApiReference = (source: string): string => {
  const text = source.trim();
  const translated = translations[text];
  if (translated !== undefined) return translated;
  if (/\p{Script=Han}/u.test(text)) missing.add(text);
  return text;
};

/** 校验并使用已审阅的英文译文 */
export const assertDataTransformApiReferenceTranslated = (): void => {
  if (missing.size)
    throw new Error(`Data transform API translations missing:\n${JSON.stringify([...missing], null, 2)}`);
};
