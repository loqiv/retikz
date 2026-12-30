/** @retikz/cli 中文 JSDoc 的审阅后英文投影 */
const translations: Readonly<Record<string, string>> = {
  'CLI 输出的结构化诊断，path 缺省表示没有可靠的 IR 位置，空串指根':
    'Structured diagnostic emitted by the CLI; an omitted path means no reliable IR location, while an empty string points to the root',
  稳定诊断码: 'Stable diagnostic code',
  面向调用方的诊断消息: 'Diagnostic message for the caller',
  '指向原始 IR 位置的 JSON Pointer；缺省表示无可靠位置，空串指根':
    'JSON Pointer into the original IR; omitted when no reliable location exists, empty string for the root',
  可选的修复提示: 'Optional fix hint',
  'CLI 包稳定错误码': 'Stable error codes for @retikz/cli',
  '未被更细分错误码覆盖的 CLI 错误': 'CLI error not covered by a more specific code',
  命令行参数或用法无效: 'Invalid CLI arguments or usage',
  '输入解析、校验、体积超限或编译失败': 'Input parsing, validation, size-limit, or compilation failure',
  'PNG 输出参数超出支持范围': 'PNG output option out of supported bounds',
  '可选 Canvas 后端不可用': 'Optional Canvas backend unavailable',
  无法定位已安装包的元数据: 'Unable to locate metadata for an installed package',
  'CLI 包稳定错误码取值': 'Stable error code values for @retikz/cli',
  'CLI 错误附带的结构化详情': 'Structured details attached to a CLI error',
  输入或编译失败对应的结构化诊断列表: 'Structured diagnostics for input or compilation failures',
  对应的命令行退出码: 'Corresponding process exit code',
  面向机器回执的短错误码: 'Short error code for machine receipts',
  'CLI 包错误的结构化构造参数': 'Structured constructor options for @retikz/cli errors',
  错误分类代码: 'Error classification code',
  与错误代码关联的结构化详情: 'Structured details associated with the error code',
  导致当前错误的原始异常或值: 'Original exception or value that caused this error',
  结构化错误的分类代码: 'Classification code of the structured error',
  与错误代码关联的结构化错误详情: 'Structured error details associated with the error code',
  面向调用方的错误消息: 'Error message for the caller',
  可选的结构化详情: 'Optional structured details',
  'CLI 包统一的结构化错误': 'Unified structured error for @retikz/cli',
  'CLI 错误码的字面量类型，默认为 `RetikzCliErrorCode`':
    'Literal type of the CLI error code; defaults to `RetikzCliErrorCode`',
  '随错误携带的结构化详情类型，默认为 `RetikzCliErrorDetails`':
    'Structured detail type attached to the error; defaults to `RetikzCliErrorDetails`',
  '使用结构化参数创建 CLI 错误': 'Creates a CLI error from structured options',
  '错误码、消息、可选详情与原始原因': 'Error code, message, optional details, and original cause',
  '判断值是否为 `RetikzCliError` 实例': 'Checks whether a value is a `RetikzCliError` instance',
  待判断的值: 'Value to check',
  '为 `RetikzCliError` 实例时返回 `true` 并收窄类型':
    'Returns `true` and narrows the type when the value is a `RetikzCliError` instance',
  '编译成功后直接供输出器消费，不持有活跃会话':
    'Compiled diagram ready for output renderers without holding an active session',
  '编译产出的渲染无关 Scene': 'Renderer-agnostic Scene produced by compilation',
  编译阶段产生的结构化告警: 'Structured warnings emitted during compilation',
  生效的主题模式: 'Effective theme mode',
  当前使用的文本度量器标识: 'Active text measurer identifier',
  '校验原始 kernel IR 并试编译一次；显式主题优先于 IR 的根主题':
    'Validates raw kernel IR and compiles it once; an explicit theme overrides the IR root theme',
  '校验原始 kernel IR 并试编译一次；显式主题优先于 IR 的根主题，并支持透传自定义扩展定义与公式下沉器':
    'Validates raw kernel IR and compiles it once; an explicit theme overrides the IR root theme, with optional custom provider definitions, contributions, and TeX lowerer',
  'Node 编程入口编译 Scene IR 时的可选扩展配置':
    'Optional extension options for compiling Scene IR via the Node programmatic API',
  '显式主题模式，优先于 IR 根 `theme.mode`': 'Explicit theme mode overriding the IR root `theme.mode`',
  '附加到默认注册表之上的自定义 Core 扩展定义': 'Custom Core provider definitions merged on top of built-in defaults',
  '附加到默认依赖解析之上的领域 provider contribution 列表':
    'Domain provider contributions merged on top of built-in dependency resolution',
  '可选的 TeX 公式下沉器': 'Optional TeX math lowerer',
  'CLI 查询目录中的单个包摘要': 'Single package summary in the CLI schema catalog',
  命令行查询使用的包短名: 'Short package key used on the command line',
  '对应的 npm 包名': 'Corresponding npm package name',
  包的能力简介: 'Brief summary of package capabilities',
  '`retikz schema` 的返回结构': 'Result returned by `retikz schema`',
  '当前 CLI 支持查询的包列表': 'Packages currently registered for CLI schema queries',
  功能包清单中的单个组件摘要: 'Single component summary from a package manifest',
  组件查询名: 'Component query name',
  组件用途简介: 'Brief summary of the component purpose',
  '`retikz schema <package>` 的返回结构': 'Result returned by `retikz schema <package>`',
  '已解析的 npm 包名': 'Resolved npm package name',
  实际解析到的包版本: 'Resolved package version',
  按名称排序的可查询组件列表: 'Queryable components sorted by name',
  '`retikz schema <package> <name>` 的返回结构': 'Result returned by `retikz schema <package> <name>`',
  '`retikz schema <package> <name> --path <p1,p2>` 批量路径查询的返回结构':
    'Result returned by batch path lookup `retikz schema <package> <name> --path <p1,p2>`',
  '按请求路径映射的输入侧属性视图；depth 为 0 时提供完整契约':
    'Input-side property views keyed by requested path; returns full contracts when depth is 0',
  批量组件查询中的单个组件Schema详情: 'Single component schema detail inside a batch component query',
  '批量组件查询中的单个组件 Schema 详情': 'Single component schema detail inside a batch component query',
  '`retikz schema <package> <name1> <name2>` 批量组件查询的返回结构':
    'Result returned by batch component lookup `retikz schema <package> <name1> <name2>`',
  '按请求顺序返回的组件 Schema 详情列表': 'Component schema details returned in the requested order',
  查询命中的组件名: 'Matched component name',
  '输入侧属性视图；depth 为 0 时提供完整契约': 'Input-side property view; returns the full contract when depth is 0',
  '`describeSchema` 查询的联合结果': 'Union result of `describeSchema` queries',
  '`describeSchema` 三级查询的联合结果': 'Union result of the three-level `describeSchema` query',
  '查询当前 CLI 支持的功能包目录': 'Lists the packages currently supported by the CLI',
  '省略或传 `undefined` 时返回受支持的包目录': 'Returns supported packages when omitted or `undefined`',
  包目录列表: 'Supported package list',
  查询指定功能包的可查询组件目录: 'Lists the queryable components of a package',
  包短名: 'Short package key',
  '省略或传 `undefined` 时返回该包可查询组件目录':
    'Returns the queryable component catalog for the package when omitted or `undefined`',
  该包的可查询组件目录: 'Queryable component catalog for the package',
  '按已安装功能包的公开目录查询指定组件的输入侧 JSON Schema，不从用户输入推导导出名':
    'Queries input-side JSON Schema for a component from an installed package catalog without deriving export names from user input',
  '指定组件的 JSON Schema 描述': 'JSON Schema description for the selected component',
  '一次加载同一组件的输入侧 JSON Schema，按多条作者属性路径返回独立视图':
    'Loads a component input JSON Schema once and returns separate views for multiple author property paths',
  '作者属性路径列表与展开深度，默认一级，0 表示完整契约':
    'Author property path list and expansion depth; defaults to 1 level, 0 returns full contracts',
  '按路径映射的组件 JSON Schema 描述': 'Component JSON Schema descriptions keyed by requested path',
  '批量查询同一功能包内多个组件的输入侧 JSON Schema':
    'Queries input-side JSON Schemas for multiple components in the same package',
  组件查询名列表: 'List of component query names',
  '展开深度，默认一级，0 表示完整契约': 'Expansion depth; defaults to 1 level, 0 returns full contracts',
  '按请求顺序返回的组件 JSON Schema 描述列表': 'Component JSON Schema descriptions in requested order',
  '按已安装功能包的公开目录查询输入侧 JSON Schema，不从用户输入推导导出名':
    'Queries input-side JSON Schema from an installed package catalog without deriving export names from user input',
  '可选的包短名；省略时返回受支持的包目录': 'Optional short package key; returns supported packages when omitted',
  '可选的组件查询名；省略时返回该包可查询组件目录':
    'Optional component query name; returns queryable components for the package when omitted',
  '作者属性路径与展开深度，默认一级，0 表示完整契约':
    'Author property path and expansion depth; defaults to 1 level, 0 returns the full contract',
  '包目录、组件目录或指定组件的 JSON Schema 描述':
    'Package catalog, component catalog, or JSON Schema description for the selected component',
  'SVG 渲染结果': 'SVG rendering result',
  输出媒体类型: 'Output media type',
  '完整 SVG 文本': 'Complete SVG markup',
  渲染阶段收集的降级告警: 'Fallback warnings collected during rendering',
  'PNG 输出选项；不指定背景则保留透明通道': 'PNG output options; preserves transparency when background is omitted',
  导出像素倍率: 'Output device pixel ratio',
  '可选的背景填充色；省略时保持透明背景': 'Optional background fill color; stays transparent when omitted',
  'PNG 渲染结果': 'PNG rendering result',
  'PNG 二进制内容': 'Encoded PNG binary payload',
  'PNG 渲染阶段收集的不支持特性告警': 'Unsupported-feature warnings collected during PNG rendering',
  '渲染已准备的 Scene，不重新编译，也不决定输出路径':
    'Renders a prepared Scene to SVG without recompiling or choosing an output path',
  '校验并编译 Retikz JSON IR，返回完整 SVG 字符串':
    'Validates and compiles Retikz JSON IR, returning a complete SVG string',
  '将已编译的 Scene 编码为 PNG；限制原生位图分配，不改变布局坐标':
    'Encodes a compiled Scene to PNG; enforces bitmap allocation limits without altering layout coordinates',
  文本度量后端标识常量: 'Text measurement backend identifier constants',
  当前生效的文本度量后端标识: 'Active text measurement backend identifier',
};

/** 将中文 JSDoc 投影为英文文案，缺少审阅后的映射时终止生成 */
export const translateCliApiReference = (source: string): string => {
  if (!/[\u3400-\u9fff]/u.test(source)) return source;

  const translation = translations[source];
  if (translation) return translation;

  throw new Error(`缺少 @retikz/cli API Reference 的审阅后英文翻译：${source}`);
};
