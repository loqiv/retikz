const translations: Readonly<Partial<Record<string, string>>> = {
  独立重建数值映射时替换的数学配置: 'Mathematical configuration replaced when rebuilding a numeric mapping',
  '替换输入域，省略时保留当前域': 'Replacement domain; omitted values retain the current domain',
  '替换输出范围（按字面范围应用，不隐式重复应用 `reverse`），省略时保留当前范围':
    'Replacement range (applied literally without implicitly re-applying `reverse`); omitted values retain the current range',
  '替换输出范围，省略时保留当前范围': 'Replacement range; omitted values retain the current range',
  '替换钳位设置，省略时保留当前设置': 'Replacement clamping; omitted values retain the current setting',
  '算法生成的代表性输入值；不包含标签或坐标轴语义':
    'Representative input values computed by the algorithm, without labels or axis semantics',
  '数值输出的反向映射；超出算法合法输入域时返回 undefined':
    'Inverse numeric mapping; returns undefined outside the algorithm input constraints',
  '使用替换配置创建独立映射，不修改当前映射；传入 `range` 时按字面范围重建，不做隐式二次翻转':
    'Creates an independent mapping with replacement settings without changing the current mapping; supplied `range` values are applied literally without an implicit second flip',
  '使用替换配置创建独立映射，不修改当前映射':
    'Creates an independent mapping with replacement settings without changing the current mapping',
  '分类区间的宽度，仅区间映射提供': 'Category interval width, provided only by interval mappings',
  相邻分类位置的间隔: 'Spacing between adjacent category positions',
  '分档映射的内部边界；无有效样本时省略': 'Internal bin boundaries; omitted when there are no valid samples',
  映射声明: 'Mapping declaration',
  '可选运行时输入；省略 values 等同空样本，定义回调始终收到数组':
    'Optional runtime inputs; omitting values means no samples, while definition callbacks always receive an array',
  '映射定义注册表，省略时使用内置定义': 'Mapping definition registry; defaults to built-in definitions',
  独立的数学映射与算法结果: 'Independent mathematical mapping and algorithm results',
  内置通用映射类型: 'Built-in general mapping types',
  '合并内置与自定义数学定义，禁止重复注册':
    'Combines built-in and custom mathematical definitions and rejects duplicate registrations',
  通用映射的输出标量: 'Output scalar of a general mapping',
  '解析后的纯数学映射；不持有名称、图元、图例或布局状态':
    'Resolved mathematical mapping without names, marks, legends, or layout state',
  '输入标量到输出值；缺值返回 undefined': 'Maps input scalars to outputs; missing values return undefined',
  实际使用的输入域: 'Effective input domain',
  实际输出范围: 'Effective output range',
  '数学解析所需的输入与资源，默认选择由宿主完成':
    'Inputs and resources for mathematical resolution; the host selects defaults',
  '参与映射训练的样本，保留真实重复观测': 'Samples used to train the mapping, preserving repeated observations',
  显式域优先于样本推断: 'An explicit domain takes precedence over sample inference',
  显式范围: 'Explicit range',
  宿主选定的缺省范围: 'Default range selected by the host',
  '是否反转输出映射方向；省略或 false 时保持原方向':
    'Whether to reverse the output mapping direction; keeps the original direction when omitted or false',
  '命名字符串插值器；不携带主题对象': 'Named string interpolators without theme objects',
  内置与自定义映射共同实现的定义: 'Definition shared by built-in and custom mappings',
  '实例参数的 JSON 对象类型': 'JSON object type of instance parameters',
  映射唯一注册类型: 'Unique registered mapping type',
  映射唯一注册标识: 'Unique registered scale kind',
  专有参数的外部解析契约: 'External parsing contract for algorithm-specific parameters',
  判断声明的字段语义是否兼容: 'Checks compatibility with declared field semantics',
  根据公共输入和实例参数构建独立映射: 'Builds an independent mapping from common inputs and instance parameters',
  '异构映射注册项，定义时通过 defineScale 保留参数关联':
    'Heterogeneous registry entry; defineScale preserves parameter association at definition time',
  '定义映射，不注册或解析实例参数': 'Defines a mapping without registering or parsing instance parameters',
  '在外部输入边界解析公共声明与注册参数，内部消费不重复解析':
    'Parses common declarations and registered parameters at the external boundary without repeated internal parsing',
  '从已类型化声明建立数学映射，宿主负责样本与默认策略选择':
    'Resolves a typed declaration; the host selects samples and default policies',
  所有内置映射与自定义映射进入同一注册路径: 'Built-in and custom mappings use the same registration path',
  独立重建映射时替换的数学配置: 'Mathematical overrides used when rebuilding a mapping independently',
  '替换输入域（连续映射为二元数值范围，分类映射为类别数组），省略时保留当前域':
    'Replaces the input domain (a two-element numeric range for continuous scales or a category array for discrete scales); omits to keep the current domain',
  '专有参数的外部解析契约（允许输入省略带默认值的字段）':
    'External parsing contract for algorithm-specific parameters (allows omitting fields with defaults)',
  '自定义映射定义列表；省略时复用只读内置映射注册表':
    'Custom scale definitions; omits to reuse the cached readonly built-in scale registry',
  '构建通用标量映射注册表，合并内置映射与自定义映射':
    'Builds a scalar scale registry merging built-in and custom mappings',
  只读的映射类型名到定义映射: 'Readonly map from scale type to definition',
  自定义映射类型名与内置或其他自定义名称重复: 'A custom scale type duplicates a built-in or another custom type',
  '定义一种可注册的通用标量映射，保留参数 schema 与解析回调的类型关联':
    'Defines a registerable scalar scale while preserving type correlation between paramsSchema and resolve',
  '映射类型名、参数 schema、字段兼容性与解析函数；不会自动注册':
    'Scale type name, parameter schema, field compatibility predicate, and resolve function; not registered automatically',
  '可传入 `resolveScaleRegistry` 注册的映射定义': 'Scale definition ready to register via `resolveScaleRegistry`',
  在外部输入边界校验映射声明及其专有参数:
    'Validates a scale declaration and its algorithm-specific parameters at the external input boundary',
  待校验的原始输入对象: 'Raw input object to validate',
  '映射定义注册表；省略时使用内置映射注册表': 'Scale definition registry; defaults to the built-in scale registry',
  '经过公共 schema 与对应映射 `paramsSchema` 解析后的映射声明':
    'Scale declaration parsed by the common schema and the matched `paramsSchema`',
  '输入结构非法、映射类型未注册或专有参数校验失败':
    'Input shape is invalid, scale type is unregistered, or algorithm-specific parameter validation fails',
  根据映射声明与样本数据构建可执行的标量映射:
    'Builds an executable scalar mapping from a scale declaration and sample data',
  '`operation` 中显式提供的 `domain` / `range` / `reverse` 优先于 `context` 中的对应字段；返回的映射方法会把第三方异常统一包装为 `RetikzDataError`':
    'Explicit `domain` / `range` / `reverse` on `operation` override `context`; returned mapping methods wrap third-party errors into `RetikzDataError`',
  '`operation` 中显式提供的 `domain` / `range` 优先于 `context` 中的对应字段；返回的映射方法会把第三方异常统一包装为 `RetikzDataError`':
    'Explicit `domain` / `range` on `operation` override `context`; returned mapping methods wrap third-party errors into `RetikzDataError`',
  '已类型化的映射声明。直接传入时按 `paramsSchema` 解析参数，复用 `parseScaleOperation` 以同一 schema 解析的参数对象时跳过重复转换':
    'Typed scale declaration. Direct calls parse parameters with `paramsSchema`. Reusing the parameter object returned by `parseScaleOperation` with the same schema skips a second conversion.',
  '可选运行时上下文（样本值、默认范围、方向反转与插值器）；省略 `values` 时按空数组处理':
    'Optional runtime context (sample values, default range, direction reversal, and interpolators); omitting `values` defaults to an empty array',
  '可选运行时上下文（样本值、默认范围与插值器）；省略 `values` 时按空数组处理':
    'Optional runtime context (sample values, default range, and interpolators); omitting `values` defaults to an empty array',
  独立的标量映射结果对象: 'Independent scalar scale resolution object',
  '映射类型未注册，或映射解析过程失败': 'Scale type is unregistered or scale resolution fails',
  映射实例参数的JSON对象类型: 'JSON object type of scale instance parameters',
  '映射实例参数的 JSON 对象类型': 'JSON object type of scale instance parameters',
  内置通用标量映射类型: 'Built-in scalar scale types',
  '内置连续数值标量映射类型集合（含 `time`）': 'Built-in continuous numeric scalar scale kinds (including `time`)',
  内置连续数值标量映射类型: 'Built-in continuous numeric scalar scale kind',
  内置分类离散标量映射类型集合: 'Built-in categorical discrete scalar scale kinds',
  内置分类离散标量映射类型: 'Built-in categorical discrete scalar scale kind',
  内置分档标量映射类型集合: 'Built-in binned scalar scale kinds',
  内置分档标量映射类型: 'Built-in binned scalar scale kind',
  内置渐变插值标量映射类型集合: 'Built-in gradient interpolating scalar scale kinds',
  内置渐变插值标量映射类型: 'Built-in gradient interpolating scalar scale kind',
  判断映射类型名是否为内置通用标量映射: 'Checks whether a scale kind is a built-in scalar scale',
  '判断映射类型名是否为内置连续数值映射（含 `time`）':
    'Checks whether a scale kind is a built-in continuous numeric scale (including `time`)',
  判断映射类型名是否为内置分类离散映射: 'Checks whether a scale kind is a built-in categorical discrete scale',
  判断映射类型名是否为内置分档映射: 'Checks whether a scale kind is a built-in binned scale',
  判断映射类型名是否为内置渐变插值映射: 'Checks whether a scale kind is a built-in gradient interpolating scale',
  待判断的映射类型名: 'Scale kind name to check',
  '当 `kind` 属于 `BuiltinDataScale` 时返回 `true`': 'Returns `true` when `kind` belongs to `BuiltinDataScale`',
  '当 `kind` 属于 `BUILTIN_CONTINUOUS_DATA_SCALES` 时返回 `true`':
    'Returns `true` when `kind` belongs to `BUILTIN_CONTINUOUS_DATA_SCALES`',
  '当 `kind` 属于 `BUILTIN_CATEGORICAL_DATA_SCALES` 时返回 `true`':
    'Returns `true` when `kind` belongs to `BUILTIN_CATEGORICAL_DATA_SCALES`',
  '当 `kind` 属于 `BUILTIN_BINNED_DATA_SCALES` 时返回 `true`':
    'Returns `true` when `kind` belongs to `BUILTIN_BINNED_DATA_SCALES`',
  '当 `kind` 属于 `BUILTIN_GRADIENT_DATA_SCALES` 时返回 `true`':
    'Returns `true` when `kind` belongs to `BUILTIN_GRADIENT_DATA_SCALES`',
};
const missing = new Set<string>();

/** 使用已核对的比例尺英文说明 */
export const translateDataScale = (source: string): string => {
  const text = source.trim();
  if (translations[text] !== undefined) return translations[text];
  if (/\p{Script=Han}/u.test(text)) missing.add(text);
  return text;
};

/** 缺译时阻止生成英文参考 */
export const assertDataScaleTranslated = (): void => {
  if (missing.size > 0) throw new Error(`Missing scale translations: ${JSON.stringify([...missing])}`);
};
