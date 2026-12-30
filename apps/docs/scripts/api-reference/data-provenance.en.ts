const translations: Partial<Record<string, string>> = {
  '使用 sink 时是否仍在返回值中保留 events；默认 false，未设置 sink 时始终保留':
    'Whether to retain returned events with a sink; defaults to false with a sink, and events are always retained without one',
  本次发出的链路事件: 'The lineage event being emitted',
  回调返回值不参与执行结果: 'The callback return value does not contribute to the execution result',
  待读取来源的行: 'Row whose provenance is being read',
  '单行来源索引；不存在时返回 undefined': 'Single-row source index, or undefined when absent',
  '行上保存的来源索引数组引用；不存在时返回 undefined':
    'Reference to the source index array stored on the row, or undefined when absent',
  待标记的输入行: 'Input rows to mark',
  '新数组及各行的浅拷贝；保留已有来源，为未标记行建立当前下标来源':
    'A new array of shallow row copies; preserves existing provenance and assigns current indices to unmarked rows',
  'data lineage 事件': 'Data lineage event',
  事件类型: 'Event kind',
  输入数据行数: 'Number of input rows',
  输入来源索引摘要: 'Input source index summary',
  'definition 声明的输入字段': 'Input fields declared by the Definition',
  输入行数: 'Number of input rows',
  'transform 在声明数组中的下标': 'Transform index in the declaration array',
  数据变换种类: 'Transform kind',
  'definition 声明的输出字段': 'Output fields declared by the Definition',
  输出行数: 'Number of output rows',
  输出来源索引摘要: 'Output source index summary',
  '诊断详情样本；仅 calculationDetails 开启时存在':
    'Diagnostic samples; present only when calculationDetails is enabled',
  'reducer operation 配置摘要；只包含 JSON-safe operation 字段，不包含行值':
    'Reducer configuration summary containing only JSON-safe operation fields, without row values',
  聚合归约种类: 'Reducer kind',
  'reducer 本次消费的行数': 'Number of rows consumed by this reducer invocation',
  'reducer 输入行来源摘要': 'Source summary of reducer input rows',
  'selector operation 配置摘要；只包含 JSON-safe operation 字段，不包含行值':
    'Selector configuration summary containing only JSON-safe operation fields, without row values',
  选择器种类: 'Selector kind',
  'selector 本次消费的行数': 'Number of rows consumed by this selector invocation',
  被选行来源摘要: 'Source summary of selected rows',
  'selector 输入行来源摘要': 'Source summary of selector input rows',
  '样本来自 transform 输入还是输出': 'Whether samples come from transform input or output',
  '裁剪后的 row 样本': 'Row samples restricted to the configured fields and limit',
  'transform 字段流事件': 'Transform field flow event',
  'data lineage 运行时开关': 'Runtime data lineage options',
  '记录 reducer 输入值或 selector 候选详情，必须显式限制行数和字段':
    'Records reducer input values or selector candidate details; row and field limits must be explicit',
  '记录字段级读取 / 产出关系': 'Records field reads and outputs',
  '记录 reducer kind、目标字段和输入字段，不记录每行输入值':
    'Records reducer kind, target fields, and input fields without per-row input values',
  '使用 sink 时是否仍在返回值中保留 events；默认 false，未设置 sink 时默认 true':
    'Whether to retain returned events when a sink is set; defaults to false with a sink and true without one',
  '记录 transform 前后 row 样本，必须显式限制行数和字段':
    'Records row samples before and after transforms; row and field limits must be explicit',
  '记录 selector kind、排序 / 分组选项和被选行 sourceIdentity，不记录候选排名':
    'Records selector kind, sorting and grouping options, and selected sourceIdentity, without candidate rankings',
  事件流式消费回调: 'Callback for consuming events as they are emitted',
  '记录 sourceIndex / sourceIndices；对象存在时默认 summary + maxIndices: 20':
    'Records sourceIndex / sourceIndices; an options object defaults to summary with maxIndices: 20',
  '记录 transform 顺序、kind、输入 / 输出行数与输入 / 输出字段':
    'Records transform order, kind, input and output row counts, and input and output fields',
  'reducer 操作摘要事件': 'Reducer operation summary event',
  'data lineage 运行结果': 'Data lineage run result',
  本次运行记录到的事件: 'Events retained for this run',
  'row sample 事件': 'Row sample event',
  'selector 操作摘要事件': 'Selector operation summary event',
  'data lineage 事件 sink': 'Data lineage event sink',
  原始数据来源事件: 'Original data source event',
  'transform step 摘要事件': 'Transform step summary event',
  数据来源索引摘要: 'Data source index summary',
  来源索引总数: 'Total number of source indices',
  '记录的来源索引；summary 模式为 capped 前缀，full 模式为完整列表':
    'Recorded source indices: a capped prefix in summary mode or the complete list in full mode',
  '记录模式；summary 是默认安全摘要，full 只在显式开启时出现':
    'Recording mode: summary is the default bounded summary; full requires explicit opt-in',
  'summary 模式下是否因 maxIndices 截断': 'Whether maxIndices truncated the list in summary mode',
  数据来源索引记录选项: 'Data source index recording options',
  'summary 模式下保留的 sourceIndices 前缀长度，必须为正整数':
    'Length of the sourceIndices prefix retained in summary mode; must be a positive integer',
  'summary 只记录 count + 前 maxIndices 个索引；full 只允许显式开启':
    'summary records count and the first maxIndices indices; full requires explicit opt-in',
  记录行值样本的安全白名单选项: 'Explicit limits and field allowlist for row value samples',
  '允许记录值的字段白名单，必须非空；不允许省略后记录整行':
    'Non-empty allowlist of fields whose values may be recorded; omitting it cannot enable whole-row recording',
  '最大记录行数，必须为正整数': 'Maximum number of recorded rows; must be a positive integer',
  数据来源索引摘要模式: 'Data source index summary mode',
  行级源序标记: 'Single-row source index marker',
  '数据进入 pipeline 时给每行打 `row[SOURCE_INDEX]=i`；Symbol 键不进 JSON.stringify，也不会被字符串路径解析读取':
    'Marks each input row with `row[SOURCE_INDEX]=i`; the Symbol key is ignored by JSON.stringify and string-path lookup',
  '组级源序标记：改行数 transform 给每个输出行打 `row[SOURCE_INDICES]=[...]`':
    'Group source index marker: transforms that change row counts mark output rows with `row[SOURCE_INDICES]=[...]`',
  '聚合 / 分箱等输出行可代表一组源行，故 provenance 记录源行索引集合':
    'Aggregation and binning outputs can represent multiple source rows, so provenance records their source indices',
  '读一行的源序标记；未打标记时返回 undefined': 'Reads a row source index; returns undefined when the row is unmarked',
  '读一行的组级源序标记；bin / summarize 输出行可能携带':
    'Reads group source indices, which may be present on bin / summarize output rows',
  给每行打源序标记: 'Assigns source index markers to rows',
  '已有行级或组级来源身份保持不变；未标记行才使用当前数组下标。object spread 会保留可枚举 symbol 属性，readFieldPath / JSON 都忽略它':
    'Preserves existing row or group provenance; only unmarked rows use their current array index. Object spread preserves enumerable symbol properties, while readFieldPath and JSON ignore them',
  数据血缘事件联合类型: 'Union type of data lineage events',
  事件种类标识: 'Event kind discriminator',
  输入行的来源索引摘要: 'Source index summary of input rows',
  变换声明读取的输入字段列表: 'Input fields declared as read by the transform',
  变换前的行数: 'Row count before the transform',
  当前变换在声明数组中的零基下标: 'Zero-based index of the current transform in the declaration array',
  变换操作类型名称: 'Transform operation kind name',
  变换声明产出的输出字段列表: 'Output fields declared as produced by the transform',
  变换后的行数: 'Row count after the transform',
  输出行的来源索引摘要: 'Source index summary of output rows',
  '计算详情样本，仅在开启 `calculationDetails` 时存在':
    'Calculation detail samples; present only when `calculationDetails` is enabled',
  归约声明读取的输入字段列表: 'Input fields declared as read by the reducer',
  '归约操作的可序列化配置摘要，不包含具体行值':
    'Serializable configuration summary of the reducer operation, excluding row values',
  归约操作类型名称: 'Reducer operation kind name',
  归约声明产出的输出字段列表: 'Output fields declared as produced by the reducer',
  本次归约消费的行数: 'Number of rows consumed by this reducer invocation',
  选择器声明读取的输入字段列表: 'Input fields declared as read by the selector',
  '选择器操作的可序列化配置摘要，不包含具体行值':
    'Serializable configuration summary of the selector operation, excluding row values',
  选择器操作类型名称: 'Selector operation kind name',
  本次选择消费的候选行数: 'Number of candidate rows consumed by this selector invocation',
  被选中行的来源索引摘要: 'Source index summary of selected rows',
  候选行的来源索引摘要: 'Source index summary of candidate rows',
  '样本采集时机：变换输入前或输出后': 'Sampling timing: before transform input or after transform output',
  按白名单字段和行数上限裁剪后的样本行: 'Sample rows trimmed to the allowlisted fields and row limit',
  变换字段读写流向事件: 'Transform field read/write flow event',
  数据血缘记录的运行时配置: 'Runtime configuration for data lineage recording',
  '是否记录归约输入值或选择器候选详情；开启时必须通过白名单显式限制行数和字段':
    'Whether to record reducer input values or selector candidate details; requires explicit row and field allowlist limits when enabled',
  是否记录字段级别的读取与产出关系: 'Whether to record field-level read and output relationships',
  '是否记录统计归约操作的类型与字段摘要（不记录具体行值）':
    'Whether to record statistics reducer kinds and field summaries without per-row values',
  '配置了 `sink` 时是否仍在返回结果中保留 `events` 数组；未设置 `sink` 时始终保留':
    'Whether to retain the `events` array in the return value when `sink` is configured; always retained when `sink` is omitted',
  '是否记录变换前后的行值样本；开启时必须通过白名单显式限制行数和字段':
    'Whether to record row value samples before and after transforms; requires explicit row and field allowlist limits when enabled',
  '是否记录行选择器的类型、选项与被选行来源摘要（不记录候选排名）':
    'Whether to record row selector kinds, options, and selected row source summaries without candidate rankings',
  流式接收血缘事件的回调函数: 'Callback receiving lineage events as a stream',
  '是否记录行来源索引；传 `true` 时使用默认摘要配置':
    'Whether to record row source indices; uses default summary options when `true`',
  '是否记录每步变换的顺序、类型、输入输出行数与字段':
    'Whether to record each transform step order, kind, input/output row counts, and fields',
  统计归约操作摘要事件: 'Statistics reducer operation summary event',
  单次运行的血缘事件收集结果: 'Collected lineage events for a single run',
  本次运行期间保留下来的血缘事件列表: 'Lineage events retained during this run',
  变换前后的行值样本事件: 'Row value sample event before or after a transform',
  行选择器操作摘要事件: 'Row selector operation summary event',
  本次产生的数据血缘事件: 'Data lineage event emitted for this step',
  '同步抛错会中断执行。记录器直接抛出已有的 `RetikzDataError`，将其他异常包装为 `RetikzDataError` 并保留原异常为 `cause`':
    'A synchronous throw interrupts execution. The recorder rethrows `RetikzDataError` directly and wraps other errors in `RetikzDataError` with the original error as `cause`.',
  '记录器忽略返回值，不等待返回的 Promise': 'The recorder ignores return values and does not await promises.',
  原始输入数据来源事件: 'Original input data source event',
  单步数据变换摘要事件: 'Single-step data transform summary event',
  '记录到的来源索引；`summary` 模式为截断后的前缀，`full` 模式为完整列表':
    'Recorded source indices: a truncated prefix in `summary` mode or the full list in `full` mode',
  当前摘要使用的记录模式: 'Recording mode used by this summary',
  '`summary` 模式下是否因超过 `maxIndices` 而被截断':
    'Whether indices were truncated due to exceeding `maxIndices` in `summary` mode',
  '`summary` 模式下最多保留的来源索引数量，必须为正整数':
    'Maximum number of source indices retained in `summary` mode; must be a positive integer',
  '来源索引记录模式；`summary` 仅保留总数与前 `maxIndices` 个索引，`full` 记录全部索引':
    'Source index recording mode: `summary` retains only the total count and first `maxIndices` indices; `full` records all indices',
  记录行值样本的安全白名单配置: 'Safe allowlist configuration for recording row value samples',
  '允许记录值的字段白名单，必须非空，禁止省略后记录整行':
    'Non-empty field allowlist permitted for value recording; cannot be omitted to record whole rows',
  '最多记录的样本行数，必须为正整数': 'Maximum number of sample rows to record; must be a positive integer',
  数据来源索引的记录模式: 'Recording mode for data source indices',
  '行级来源下标的 Symbol 键': 'Symbol key for single-row provenance index',
  '数据进入变换流程时可写入 `row[SOURCE_INDEX] = i`；Symbol 键不会出现在 `JSON.stringify` 或字符串字段路径读取中':
    'May be assigned as `row[SOURCE_INDEX] = i` when data enters the pipeline; Symbol keys are ignored by `JSON.stringify` and string field-path lookups',
  '组级来源下标集合的 Symbol 键': 'Symbol key for group-level provenance indices',
  '聚合、分箱等改变行数的变换可写入 `row[SOURCE_INDICES] = [...]`，记录该输出行对应的一组原始行下标':
    'Row-changing transforms such as aggregation and binning may assign `row[SOURCE_INDICES] = [...]` to record the source row indices backing an output row',
  读取单行数据的来源下标: 'Reads the single-row provenance index',
  待读取来源的数据行: 'Data row whose provenance is read',
  '零基来源下标；未打标记时返回 `undefined`': 'Zero-based source index, or `undefined` when untagged',
  读取单行数据的组级来源下标列表: 'Reads the group-level provenance index list of a row',
  '待读取来源的数据行（如分箱或汇总输出行）':
    'Data row whose provenance is read (such as a bin or summarize output row)',
  '挂在行上的来源下标数组引用；不存在时返回 `undefined`':
    'Reference to the source index array attached to the row, or `undefined` when absent',
  '为单行数据挂载受控的单行来源下标，不修改输入行对象':
    'Attaches a validated single-row provenance index to a row without mutating the input row',
  '写入内部来源标记并清除已有的组级来源标记，适合外部引擎或自定义变换在构造输出行时显式建立溯源':
    'Writes the internal single-row provenance marker and clears any group-level marker; useful for external engines or custom transforms constructing output rows',
  目标数据行: 'Target data row',
  非负整数形式的零基输入下标: 'Non-negative integer zero-based input row index',
  带有单行来源标记的新行对象: 'New row object carrying the single-row provenance marker',
  '`index` 不是非负整数时抛出': 'Thrown when `index` is not a non-negative integer',
  '为单行数据挂载受控的组级来源下标集合，不修改输入行对象':
    'Attaches a validated group-level provenance index list to a row without mutating the input row',
  '写入内部组级来源标记并清除已有的单行来源标记；适合外部引擎或自定义改行数变换构造聚合/分箱输出行':
    'Writes the internal group-level provenance marker and clears any single-row marker; useful for external engines or custom row-changing transforms constructing aggregated or binned output rows',
  非负整数形式的零基输入下标数组: 'Array of non-negative integer zero-based input row indices',
  带有组级来源标记的新行对象: 'New row object carrying the group-level provenance marker',
  '`indices` 包含非非负整数元素时抛出': 'Thrown when `indices` contains an element that is not a non-negative integer',
  浅拷贝数据行并移除原有的单行与组级来源标记:
    'Shallow-copies a data row and strips existing single-row and group-level provenance markers',
  '当某批数据行要作为新数据源重新绑定时调用，避免携带旧数据源的来源下标':
    'Call when rebinding output rows as a fresh dataset to avoid carrying over source indices from an upstream source',
  原始数据行: 'Original data row',
  去除单行与组级来源标记后的新行对象: 'New row object with single-row and group-level provenance markers removed',
  数据血缘事件流式消费回调: 'Streaming callback consuming data lineage events',
};
const missing = new Set<string>();

/** 使用已审阅的溯源英文说明 */
export const translateDataProvenance = (source: string): string => {
  const text = source.trim();
  if (translations[text] !== undefined) return translations[text];
  if (/\p{Script=Han}/u.test(text)) missing.add(text);
  return text;
};

/** 缺译时阻止发布英文参考 */
export const assertDataProvenanceTranslated = (): void => {
  if (missing.size) throw new Error(`Missing provenance translations: ${JSON.stringify([...missing], null, 2)}`);
};
