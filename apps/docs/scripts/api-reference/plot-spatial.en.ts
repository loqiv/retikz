/** 比例尺与坐标系公开契约的英文说明 */
const translations: Partial<Record<string, string>> = {
  '坐标系注册键，默认取操作的 `type`': 'Coordinate registry key, defaulting to the operation’s `type`',
  '从定义的 `type` 推断的注册键，约束坐标操作的判别值':
    'Registry key inferred from the definition’s `type`, constraining the operation discriminator',
  '位置调整注册键，默认取操作的 `kind`': 'Position adjustment registry key, defaulting to the operation’s `kind`',
  'PlotScale 组件的 React 作者属性': 'React authoring props for the PlotScale component',
  '绑定的定位维度；极坐标下 `x` 为角向，`y` 为径向':
    'Bound position dimension; in polar coordinates `x` is angular and `y` is radial',
  '绑定的定位维度；极坐标下 `x` 为角向，`y` 为径向，自定义坐标系可绑定任意角色名':
    'Bound position dimension; in polar coordinates `x` is angular and `y` is radial, and custom coordinates can bind any role name',
  '位置留白；分类比例尺保留类别域并压缩输出范围':
    'Position padding; categorical scales retain their category domain and compress the output range',
  '是否反转输出映射方向；省略或 `false` 时保持原方向':
    'Whether to reverse the output mapping direction; keeps the original direction when omitted or `false`',
  对数底数: 'Logarithm base',
  幂次指数: 'Power exponent',
  幂次位置比例尺: 'Power position scale',
  '显式数值或时间定义域；省略时从绑定数据推断':
    'Explicit numeric or temporal domain; inferred from bound data when omitted',
  '单值定义域的展开跨度；省略时按比例尺类型默认处理':
    'Expansion span for a single-value domain; defaults by scale type when omitted',
  对数位置比例尺: 'Logarithmic position scale',
  线性区宽度常数: 'Width constant of the linear region',
  对称对数位置比例尺: 'Symmetric logarithmic position scale',
  '除 `log` 与 `symlog` 外的连续位置比例尺': 'Continuous position scale other than `log` and `symlog`',
  '除 `log`、`pow` 与 `symlog` 外的连续位置比例尺': 'Continuous position scale other than `log`, `pow`, and `symlog`',
  自定义比例尺类型名: 'Custom scale type name',
  可选自定义定义域: 'Optional custom domain',
  可选自定义值域: 'Optional custom range',
  '透传给自定义 `ScaleDefinition.paramsSchema` 的 JSON 参数':
    'JSON parameters passed through to the custom `ScaleDefinition.paramsSchema`',
  作者侧内置的位置比例尺类型: 'Built-in position scale types supported by the authoring API',
  '声明某个坐标维度所用的位置比例尺输入（支持内置与自定义比例尺及自定义坐标角色）':
    'Input declaring the position scale for a coordinate dimension, supporting built-in and custom scales as well as custom coordinate roles',
  '位置比例尺可配置的坐标维度（内置 `x` / `y` 或自定义坐标系角色名）':
    'Coordinate dimensions configurable for position scales (built-in `x` / `y` or custom coordinate role names)',
  首尾留白在范围两端的分配比例: 'Distribution ratio of outer padding between the two range ends',
  '显式分类定义域优先。省略时按字段 `order` 排序，未指定排序时按首次出现顺序去重':
    'An explicit domain wins. Otherwise use the field `order`, then distinct categories in order of first appearance.',
  相邻带宽间距占步长的比例: 'Gap between adjacent bands as a fraction of the step',
  '首尾外侧留白占步长的比例；省略时等于 `paddingInner`':
    'Outer padding as a fraction of the step; defaults to `paddingInner` when omitted',
  分类带宽比例尺类型: 'Categorical band scale type',
  首尾外侧留白占步长的比例: 'Outer padding as a fraction of the step',
  分类点位比例尺类型: 'Categorical point scale type',
  作者侧支持的位置比例尺类型: 'Position scale types supported by the authoring API',
  声明某个坐标维度所用的位置比例尺输入: 'Input declaring the position scale for a coordinate dimension',
  位置比例尺可配置的坐标维度: 'Coordinate dimensions configurable for position scales',
  '将离散类别映射为等宽区间的带状比例尺 IR': 'Band scale IR mapping discrete categories to equal-width intervals',
  分类标量取值: 'Categorical scalar value',
  '自定义比例尺配置，运行时由 `ScaleDefinition` 精确校验并解析':
    'Custom scale configuration validated and resolved by `ScaleDefinition` at runtime',
  '连续发散色阶比例尺 IR，围绕中点向两侧发散':
    'Continuous diverging color scale IR diverging from a midpoint toward both sides',
  位置比例尺的定义域留白配置: 'Domain padding configuration for a position scale',
  '线性比例尺 IR': 'Linear scale IR',
  '对数比例尺 IR，定义域须全为正数': 'Logarithmic scale IR requiring a strictly positive domain',
  '序数比例尺 IR，将离散类别映射到离散视觉输出（如颜色）':
    'Ordinal scale IR mapping discrete categories to discrete visual outputs such as colors',
  '将离散类别映射为等距点的点比例尺 IR': 'Point scale IR mapping discrete categories to equally spaced points',
  '幂比例尺 IR': 'Power scale IR',
  '分位分箱色阶比例尺 IR，按数据分位数切分颜色档位':
    'Quantile binned color scale IR partitioning colors by data quantiles',
  '等宽分箱色阶比例尺 IR': 'Equal-width binned color scale IR',
  '径向比例尺 IR，输出面积感知半径，适用于极坐标或玫瑰图':
    'Radial scale IR producing area-proportional radii for polar or rose charts',
  '内置比例尺联合，包含连续、离散、时间、颜色及分箱映射类型':
    'Built-in scale union covering continuous, discrete, temporal, color, and binned mappings',
  '比例尺操作，包含内置比例尺配置或自定义比例尺配置':
    'Scale operation combining built-in and custom scale configurations',
  '连续顺序色阶比例尺 IR': 'Continuous sequential color scale IR',
  '平方根比例尺 IR，面积感知且为 `size` 通道默认派生目标':
    'Square-root scale IR with area-proportional sizing, used as the default derived scale for the `size` channel',
  '对称对数比例尺 IR，适用于跨零或含负值的宽幅数据':
    'Symmetric logarithmic scale IR for wide-range data crossing zero or containing negative values',
  '阈值分箱色阶比例尺 IR，按自定义升序断点切分颜色档位':
    'Threshold binned color scale IR partitioning colors by custom ascending breakpoints',
  '时间比例尺 IR，映射毫秒时间戳': 'Time scale IR mapping millisecond timestamps',
  '归一化只读位置比例尺接口，使连续、带状与点比例尺对坐标投影和引导组件暴露统一不可变形态':
    'Normalized read-only position scale interface exposing a uniform immutable shape for continuous, band, and point scales to projectors and guides',
  '统一封装带宽、离散步长与刻度生成；连续比例尺与点比例尺的 `bandwidth` 恒为 `0`。范围变更通过内部重建产生新实例，绝不原地修改已发布比例尺':
    'Encapsulates bandwidth, discrete step, and tick generation; `bandwidth` is always `0` for continuous and point scales. Range updates rebuild a new instance internally and never mutate published scales in place',
  '分类带宽（连续或点比例尺为 `0`，带状比例尺为单个类别宽度）':
    'Categorical bandwidth (`0` for continuous or point scales, single-category width for band scales)',
  '将数据值映射为角色输出坐标（连续比例尺直接映射，band 取带宽中心，point 取点位）；非法值返回 `NaN`':
    'Maps a data value to a role output coordinate (direct for continuous, band center for band, point position for point); returns `NaN` for invalid values',
  '当前输入定义域；连续比例尺为 `[min, max]`，分类比例尺为类别序列':
    'Current input domain: `[min, max]` for continuous scales or the category sequence for categorical scales',
  '当前实际生效的输出范围 `[start, end]`（已应用 `reverse`）':
    'Effective output range `[start, end]` after applying `reverse`',
  '返回当前输出范围 `[start, end]`': 'Returns the current output range `[start, end]`',
  '指定 role 的逻辑布局范围覆盖（未应用目标比例尺 `reverse`）；用于 scaffold track 与 placement 约束传递角色范围':
    'Logical layout range overrides per role (before applying the target scale’s `reverse`), used by scaffold tracks and placement containment',
  '当前值域下的离散刻度步长；连续比例尺为 `0`': 'Discrete tick step under the current range; `0` for continuous scales',
  '供引导组件格式化标签使用的刻度值族；自定义比例尺可省略以保留原刻度标签':
    'Tick value family used by guides to format labels; custom scales may omit it to preserve original tick labels',
  '生成刻度值与格式化标签；连续映射生成数值或时间刻度，分类映射为每个类别生成一个刻度':
    'Generates tick values and formatted labels: numeric or temporal ticks for continuous scales, and one tick per category for categorical scales',
  位置比例尺声明组件: 'Position scale declaration component',
  '绑定哪个定位维度；polar 下 x 为角向，y 为径向':
    'Position dimension to bind; x is angular and y radial in polar coordinates',
  '位置留白；分类尺度保留类别域并压缩输出范围':
    'Position padding; categorical scales retain their category domain and compress the output range',
  '对数底数；省略时为 10': 'Logarithm base; defaults to 10 when omitted',
  '显式数值 / 时间 domain；省略时从绑定数据推断':
    'Explicit numeric or temporal domain; inferred from bound data when omitted',
  '单值 domain 展开跨度；省略时按 scale 类型默认':
    'Span used to expand a single-value domain; the default depends on the scale type',
  '对数位置 scale': 'Logarithmic position scale',
  '线性区宽度常数；省略时为 1': 'Width constant of the linear region; defaults to 1 when omitted',
  '对称对数位置 scale': 'Symmetric logarithmic position scale',
  '除 log / symlog 外的连续位置 scale': 'Continuous position scale other than log or symlog',
  '首尾留白在范围两端的分配方式；省略时为 0.5':
    'Distribution of outer padding between the two range ends; defaults to 0.5',
  '显式分类 domain；省略时按数据出现顺序推断':
    'Explicit category domain; inferred in data encounter order when omitted',
  '相邻 band 间距占 step 的比例；省略时为 0.1': 'Gap between adjacent bands as a fraction of step; defaults to 0.1',
  '首尾外侧留白占 step 的比例；省略时等于 paddingInner':
    'Outer padding as a fraction of step; defaults to paddingInner',
  '分类带宽 scale 类型': 'Category band scale type',
  '首尾外侧留白占 step 的比例；省略时为 0.5': 'Outer padding as a fraction of step; defaults to 0.5',
  '分类点位 scale 类型；不接受连续 domain 配置':
    'Category point scale type; does not accept continuous domain configuration',
  'React DSL 里当前暴露的位置 scale 类型': 'Position scale types currently exposed by the React DSL',
  '<PlotScale> props：声明某个坐标维度使用的 scale 类型':
    '<PlotScale> props: declares the scale type for a position dimension',
  '位置 scale 可配置的坐标维度': 'Configurable position scale dimension',
  将离散类别映射为带宽区间的比例尺: 'Scale that maps discrete categories to bands',
  '分类标量：类别取值': 'Categorical scalar value',
  '自定义 scale operation（运行时由 ScaleDefinition 精确校验并解析；type 排除内置）':
    'Custom scale operation validated and resolved by ScaleDefinition at runtime; type excludes built-ins',
  'diverging color scale（连续发散色阶；有中点的量两侧异色）':
    'Diverging continuous color scale with different colors on either side of a midpoint',
  'position scale 的 domain padding': 'Position scale domain padding',
  '线性 scale': 'Linear scale',
  'log scale（连续对数，domain 全正）': 'Continuous logarithmic scale with a strictly positive domain',
  'ordinal scale（分类 → 离散输出，颜色）': 'Ordinal scale mapping categories to discrete color outputs',
  将离散类别映射为等距点的比例尺: 'Scale that maps discrete categories to equally spaced points',
  'pow scale（连续幂）': 'Continuous power scale',
  'quantile color scale（分位离散化；按数据分位切档 → 离散色，无显式数值 domain）':
    'Quantile color scale that partitions data into quantiles; no explicit numeric domain',
  'quantize color scale（等宽离散化；连续 domain 等宽切档 → 离散色）':
    'Quantize color scale that divides a continuous domain into equal-width bins',
  'radial scale（径向，面积感知半径；极坐标 / 玫瑰图值轴）':
    'Radial scale with area-proportional radii for polar and rose charts',
  '比例尺联合，包含连续、离散、时间、颜色及分段映射类型':
    'Scale union covering continuous, discrete, temporal, color, and piecewise mappings',
  'scale operation（内置精确 13-union ∪ 自定义 type 开放配置）':
    'Scale operation combining built-in configurations with open custom type configuration',
  'sequential color scale（连续顺序色阶；continuous / temporal color 主力）':
    'Sequential continuous color scale for continuous or temporal color values',
  'sqrt scale（连续平方根，面积感知；size 通道默认派生目标）':
    'Square-root scale with area-proportional sizing; the default derived scale for size channels',
  'symlog scale（对称对数，近零线性、尾部对数；跨零 / 含负的宽幅数据）':
    'Symmetric logarithmic scale: linear near zero and logarithmic in the tails, supporting negative and mixed-sign data',
  'threshold color scale（阈值离散化；自定义升序断点切档 → 离散色）':
    'Threshold color scale partitioned by custom ascending breakpoints',
  'time scale（连续时间，epoch ms）': 'Continuous time scale using epoch milliseconds',
  '归一化位置 scale：连续 / band / point 对 projector & guide 暴露同一形态':
    'Normalized position scale shared by continuous, band, and point mappings for projectors and guides',
  '把「band 起点 vs 中心」「bandwidth 是否为 0」「类别 vs 数值刻度」收进一层；\n  下游（projector / guide / bar）只认 coordinate + bandwidth + ticks，不各自分支 scale 类型。\n  连续 scale 使用 bandwidth=0 + coordinate=scale(value)，与 band / point scale 对齐到同一接口':
    'Unifies band centers, bandwidth, and categorical or numeric ticks. Projectors, guides, and bars consume coordinate, bandwidth, and ticks without branching on the scale type. Continuous scales use bandwidth=0 and coordinate=scale(value).',
  '数据值 → 坐标（连续=scale(value)；band=band 中心；point=点位）；非法值返回 NaN，调用方据此跳过':
    'Maps a data value to a coordinate: continuous output, band center, or point position; invalid values return NaN for the caller to skip',
  '当前输入域；连续 scale 返回 [min, max]，分类 scale 返回类别序列':
    'Current input domain: [min, max] for continuous scales or an ordered category sequence',
  '当前 range [start, end]（屏幕坐标，y 可能倒置）': 'Current screen-coordinate range [start, end]; y may be reversed',
  '最终 range 下的离散刻度间距（band / point 为正 step；continuous 为 0）':
    'Discrete tick spacing in the final range: a positive step for band and point scales, zero for continuous scales',
  'guide 标签格式化用的刻度值族；自定义 scale 可省略并保留原 tick 标签':
    'Tick value family used by guide formatters; custom scales may omit it to preserve original labels',
  '刻度 + 标签（连续映射生成数值或时间刻度；band / point = 每类别一刻度，落 band 中心 / 点位）':
    'Ticks and labels: continuous scales generate numeric or temporal ticks; band and point scales return one tick per category at its center or point',
  'position scale 的刻度值族，用于 guide 标签格式化': 'Position scale tick value family used by guide formatters',
  '刻度值 + 标签集（axis 与同维 grid 复用同一份）':
    'Tick values and labels shared by axes and grids of the same dimension',
  '与 values 逐项对应的格式化标签': 'Formatted labels corresponding one-to-one with values',
  按显示顺序排列的刻度原始值: 'Raw tick values in display order',
  'position scale 的拓扑连续性': 'Topological continuity of a position scale',
  'Plot 坐标系编写输入：字符串简写、内置对象配置或自定义坐标配置':
    'Plot coordinate authoring input: string shorthand, built-in object configuration, or custom coordinate configuration',
  '直线方向，`horizontal`（`0°`）、`vertical`（`-90°`）或任意有限角度（度，屏幕顺时针）':
    'Line direction: `horizontal` (`0°`), `vertical` (`-90°`), or any finite angle in degrees (clockwise in screen coordinates)',
  '不同 definition 的 schema 泛型不同，registry 只负责执行 parse':
    'Definitions have different schema types; the registry only executes parse',
  坐标系唯一注册键: 'Unique registration key of the coordinate system',
  '坐标帧投影正交单元（`CoordinateCell`）得到的几何形态':
    'Geometry produced by projecting an orthogonal unit (`CoordinateCell`) through a coordinate frame',
  '笛卡尔坐标系产出轴对齐矩形 `rect`，极坐标系产出环形扇区 `sector`，曲线或自定义坐标系通过密采样产出闭合轮廓 `contour`':
    'Cartesian coordinates produce axis-aligned `rect` geometry, polar coordinates produce annular `sector` geometry, and curved or custom coordinates sample edges into a closed `contour`',
  轴对齐矩形投影: 'Axis-aligned rectangle projection',
  环形扇区投影: 'Annular sector projection',
  密采样闭合轮廓投影: 'Densely sampled closed contour projection',
  '原始角色值经各角色位置比例尺映射；支持角色空间位置调整时必须提供':
    'Maps raw role values through their position scales; required when role-space placement adjustments are supported',
  '角色空间位置调整边界约束所需的坐标边界度量；未提供时不支持要求自动约束的位置调整':
    'Coordinate boundary metrics required for role-space adjustment containment; when omitted, adjustments requiring automatic containment are unsupported',
  '二维通道投影便捷方法，委托 `projectRoles`；不适用时返回 `null`':
    'Convenience 2D channel projection delegating to `projectRoles`; returns `null` when inapplicable',
  '将正交单元投影为可绘制几何形态（可选），提供后才支持区间类图元\n将各角色的尺度输出区间投影为可绘制单元几何':
    'Optional projection from an orthogonal unit to drawable geometry; enables interval marks by projecting role scale output intervals into renderable cell geometry',
  '曲线或自定义坐标帧可借助 `densifyCellContour` 密采样为轮廓；未提供时区间类图元将报错':
    'Curved or custom coordinate frames can sample edges into a contour via `densifyCellContour`; interval marks fail when omitted',
  '已映射角色值投影为屏幕坐标；支持角色空间位置调整时必须提供':
    'Projects mapped role values to screen coordinates; required when role-space placement adjustments are supported',
  '按 `roles` 顺序将原始角色值投影为屏幕坐标；遇到非有限值时返回 `null`':
    'Projects raw role values in `roles` order to screen coordinates; returns `null` for non-finite inputs',
  '沿坐标几何连接两个已映射角色端点；无法投影时返回 `null`':
    'Connects two mapped role endpoints along coordinate geometry; returns `null` when projection fails',
  '位置角色顺序，决定从编码提取并传入 `mapRoles` 与 `projectPoint` 的参数顺序':
    'Order of position roles determining how values are extracted from encodings and passed to `mapRoles` and `projectPoint`',
  '已映射角色数值向量投影为屏幕点坐标；遇到非有限值时返回 `null`':
    'Projects a mapped role numeric vector to a screen point; returns `null` for non-finite values',
  '位置角色顺序，决定从编码提取并传入 `projectRoles` 的参数顺序':
    'Order of position roles determining how values are extracted from encodings and passed to `projectRoles`',
  '各角色的位置比例尺（可选），供引导组件绘制坐标轴': 'Optional position scales by role used by guides to draw axes',
  '自定义轴沿当前角色的刻度采样，其他角色固定在各自的首个刻度，缺少对应比例尺时取零。省略此表时不绘制自定义轴':
    'A custom axis samples its own ticks. Other roles use their first tick or zero if no scale exists. Omitting this table disables custom axes.',
  '映射后角色参数递增时的屏幕切向量，与 `mapRoles`、`projectPoint` 同源':
    'Screen tangent vector as a mapped role parameter increases; shares the split projection model with `mapRoles` and `projectPoint`',
  '返回有限非零向量，奇点或尖点返回 `null`；显式节点定向要求提供此能力':
    'Returns a finite nonzero vector, or `null` at a singularity or cusp; required for explicit node orientation',
  '坐标系注册类型标识（内置如 `cartesian2D`，自定义为其注册的 `type`）':
    'Registered coordinate type discriminator (built-in such as `cartesian2D`, or a custom registered `type`)',
  '完整 coordinate operation schema，其 `type` 字段须与定义一致':
    'Complete coordinate operation schema whose `type` field must match the definition',
  '坐标系唯一注册键，须与 `schema` 声明的 `type` 字面量一致':
    'Unique registration key of the coordinate system, matching the literal `type` declared by `schema`',
  '坐标系定义解析回调 `resolve` 接收的共享上下文':
    'Shared context received by the coordinate definition `resolve` callback',
  '暴露坐标系无关的画布尺寸、数据收集、比例尺解析、引导组件下沉与来源追踪能力':
    'Exposes coordinate-independent canvas sizing, data collection, scale resolution, guide lowering, and provenance helpers',
  '图例预留区域；内置坐标系据此收窄绘图区，自定义坐标系可按需决定是否消费':
    'Legend reservation area; built-in coordinates narrow the plot area accordingly, while custom coordinates may consume it as needed',
  运行时坐标帧能力契约: 'Capability contract for runtime coordinate frames',
  '将正交单元投影为可绘制几何形态（可选），提供后才支持区间类图元':
    'Optional projection from an orthogonal unit to drawable geometry; enables interval marks when provided',
  '`createCoordinateFrame` 的运行时投影与可选能力配置':
    'Runtime projection and optional capability configuration for `createCoordinateFrame`',
  '保留注册的真实 `type`，挂载必填的 `mapRoles` / `projectPoint` 两段投影及可选空间能力；默认自动获得任意维度曲线与二维单元采样兜底（可分别通过 `supportsSegmentProjection: false` / `supportsCellProjection: false` 显式关闭）':
    'Preserves the registered `type` while attaching required `mapRoles` / `projectPoint` projections and optional spatial capabilities; enables arbitrary-dimensional curve and 2D cell sampling fallbacks by default (opt out explicitly via `supportsSegmentProjection: false` / `supportsCellProjection: false`)',
  '位置角色顺序，决定 `mapRoles` 与 `projectPoint` 接收的向量槽位顺序':
    'Order of position roles determining the vector slot order passed to `mapRoles` and `projectPoint`',
  '坐标帧核心投影函数与可选空间能力配置，详见 `CoordinateFrameOptions`':
    'Core projection callbacks and optional spatial capabilities for the frame; see `CoordinateFrameOptions`',
  '`createCoordinateFrame` 的可选运行时能力配置':
    'Optional runtime capability configuration for `createCoordinateFrame`',
  '原始角色值经位置比例尺映射；支持角色空间位置调整时须与 `projectMappedRoles` 一同提供':
    'Maps raw role values through position scales; provide together with `projectMappedRoles` to support role-space placement adjustments',
  角色空间位置调整边界约束所需的坐标边界度量:
    'Coordinate boundary metrics required for role-space placement containment',
  '正交单元到几何形态的投影函数；提供后才支持区间类图元，省略时区间类图元直接报错':
    'Projection function from orthogonal units to cell geometry; enables interval marks when provided, and interval marks throw when omitted',
  '已映射角色值投影到屏幕；支持角色空间位置调整时须与 `mapRoles` 一同提供':
    'Projects mapped role values to the screen; provide together with `mapRoles` to support role-space placement adjustments',
  '各角色位置比例尺，供引导组件绘制坐标轴；省略表示该坐标系不绘制坐标轴':
    'Position scales by role for drawing axes; omission disables axis drawing',
  '一维笛卡尔直线坐标系配置（cartesian1D）':
    'One-dimensional Cartesian straight-line coordinate configuration (cartesian1D)',
  '内置坐标系配置（cartesian2D、polar2D、cartesian1D 或 polar1D）':
    'Built-in coordinate configuration (cartesian2D, polar2D, cartesian1D, or polar1D)',
  '坐标系配置，包含内置坐标系或自定义坐标系': 'Coordinate configuration combining built-in and custom coordinates',
  '自定义坐标系配置，其投影行为由运行时 `CoordinateDefinition` 提供':
    'Custom coordinate configuration whose projection behavior is supplied by a runtime `CoordinateDefinition`',
  '一维极坐标圆周坐标系配置（polar1D）': 'One-dimensional polar circular coordinate configuration (polar1D)',
  '二维极坐标系配置（polar2D）': 'Two-dimensional polar coordinate configuration (polar2D)',
  '位置角色重复、`maxAxisReservePasses` 非正整数或注册类型冲突':
    'Position roles are duplicated, `maxAxisReservePasses` is not a positive integer, or the registered type conflicts',
  '`<Plot coordinate>` 入口形态：字符串简写、内置对象配置或自定义坐标配置':
    '`<Plot coordinate>` input: string shorthand, built-in object configuration, or custom coordinate configuration',
  'registry 内部使用的宽类型': 'Wide type used by the registry',
  'registry 需要存放不同 operation 泛型的 definition；取出后由具体 schema parse 收窄，因此 resolve 入参在表内用 never 防止误调':
    'The registry stores definitions with different operation types. Each schema narrows its operation before invocation; never prevents calling resolve directly through the wide registry type.',
  '内部宽类型占位；真正调用前必须用该 definition.schema 解析 operation':
    'Wide internal placeholder; parse the operation with this definition.schema before invocation',
  '泛型擦除后的可选 scale binding；调用前必须先由 schema 收窄 operation':
    'Optional scale binding with its generic type erased; narrow the operation with the schema before invocation',
  '不同 definition 的 schema 泛型不同，registry 只关心能从中提取 type 并执行 parse':
    'Definitions have different schema types; the registry only needs to extract type and parse operations',
  '坐标系无关的正交单元，按位置角色记录比例尺输出空间中的区间（端点不要求有序），供 `projectCell` 投影为 `CellGeometry`':
    'Coordinate-independent orthogonal cell mapping position roles to scale-output intervals (endpoints need not be ordered), projected to `CellGeometry` by `projectCell`',
  'frame 投影 cell 的产物：闭式快路（rect / sector）⊕ contour 兜底（判别 union）':
    'Projected cell geometry: closed-form rectangles or sectors, or a contour',
  'cartesian → rect（轴对齐矩形）、polar → sector（环楔），皆 O(1) 闭式参数；曲线 / 自定义 frame\n  经自身投影把四边密采样成 contour 顶点环。mark 侧据 kind 统一装配 core Node（rect→rectangle、sector→sector、\n  contour→contour shape），不再按坐标系分叉':
    'Cartesian coordinates produce axis-aligned rectangles and polar coordinates annular sectors using constant-time parameters. Curved or custom frames sample cell edges into a contour. Marks assemble Core nodes by geometry kind: rectangle, sector, or contour, without branching on coordinate type.',
  投影后矩形的完整高度: 'Full height of the projected rectangle',
  '区分矩形、环形扇区与一般轮廓投影': 'Distinguishes rectangle, annular sector, and general contour projections',
  投影后矩形中心的屏幕坐标: 'Screen coordinates of the projected rectangle center',
  投影后矩形的完整宽度: 'Full width of the projected rectangle',
  环形扇区圆心的屏幕坐标: 'Screen coordinates of the annular sector center',
  '扇区终止角，单位为度': 'Sector end angle in degrees',
  环形扇区的内侧半径: 'Inner radius of the annular sector',
  环形扇区的外侧半径: 'Outer radius of the annular sector',
  '扇区起始角，单位为度': 'Sector start angle in degrees',
  按边界顺序排列的屏幕坐标顶点: 'Screen-coordinate vertices in boundary order',
  '具备 cell 几何投影能力的运行时坐标帧': 'Runtime coordinate frame supporting cell geometry projection',
  '原始角色值经各 role 的 position scale 映射；支持 role-space placement 时必须提供':
    'Maps raw role values through their position scales; required for role-space placement',
  'role-space containment 所需的 coordinate 边界度量；未提供时不能消费要求自动 containment 的 adjustment':
    'Coordinate boundary metrics for role-space containment; required by adjustments requesting automatic containment',
  '投影别名：2 通道便捷形态，委托 projectRoles；不适用时返回 null':
    'Convenient two-channel projection delegating to projectRoles; returns null when inapplicable',
  '正交 cell → CellGeometry（可选）：实现了才支持 cell 类 mark（interval / sector / rect）\n将各角色的尺度输出区间投影为可绘制单元几何':
    'Optional orthogonal cell-to-CellGeometry projection for interval, sector, and rectangle marks. Projects role output intervals into renderable cell geometry.',
  '曲线 / 自定义 frame 自行把 cell 四边经自身几何投影密采样成 contour（用引擎 helper densifyCellContour）；\n不回传 → cell 类 mark 在该坐标系 fail-loud（无引擎自动兜底——「输出空间→屏幕」后段映射只有 frame 自己有）':
    'Curved or custom frames sample cell edges using their own projection and densifyCellContour. Without this capability, cell marks fail explicitly; the engine cannot supply the frame-specific output-to-screen mapping.',
  '已映射角色值投影到屏幕；支持 role-space placement 时必须提供':
    'Projects mapped role values to the screen; required for role-space placement',
  'N 通道投影：按 roles 序传值 → 屏幕点；非有限 → null（跳过）':
    'Projects values in roles order to a screen point; non-finite inputs return null and are skipped',
  '映射后的角色端点沿坐标几何连接；无法投影时返回 null':
    'Connects mapped role endpoints along coordinate geometry; returns null when projection is impossible',
  '位置角色序（消费哪些 mark 通道，按序喂 projectRoles）':
    'Position role order determining which mark channels feed projectRoles',
  '各角色的位置 scale（可选）：供 guide 画轴用——取该角色刻度、其余角色锚在各自 domain 起点，\n沿 projectRoles 密采样得曲线轴线 + 刻度点。不回传 → 该坐标系不画轴':
    "Optional position scales by role for guides. Guides take each role's ticks, anchor other roles at their domain starts, and sample projectRoles to form curved axes and tick positions. Omitted scales disable axes.",
  '是否支持绘图区背景、边框和区域锚点': 'Whether plot-area backgrounds, borders, and region anchors are supported',
  '映射后角色参数递增时的屏幕切向；与 mapRoles / projectMappedRoles 同源':
    'Screen tangent as a mapped role parameter increases; shares the split projection model',
  '返回有限非零向量；奇点或尖点返回 null。显式节点定向要求提供此能力，Guide 缺省仍可数值求切向':
    'Returns a finite nonzero vector, or null at a singularity or cusp. Explicit node orientation requires this capability; guides can otherwise estimate tangents numerically.',
  '坐标系注册 type；内置用其判别串（如 `cartesian2D`），自定义用自己的 type（如 `bridge` / `sine`）':
    'Registered coordinate type: a built-in discriminator such as cartesian2D or a custom name such as bridge or sine',
  坐标单元投影选项: 'Cell projection options',
  '默认沿坐标几何连接；straight 直接连接投影后的角点':
    'Follows coordinate geometry by default; straight connects projected corners directly',
  坐标系运行时定义: 'Runtime coordinate definition',
  'definition 是含函数的运行时对象，不进入 JSON IR；IR 只保存 `{ type, ...config }` 形态的 coordinate operation':
    'A definition is a runtime object containing functions and is not stored in JSON IR; IR stores only the coordinate operation as `{ type, ...config }`',
  '坐标系 schema 解析的操作类型，关联尺度绑定与坐标解析':
    'Operation type parsed by the coordinate schema, connecting scale bindings with coordinate resolution',
  位置角色的输出空间边界度量能力: 'Output-space boundary metrics for position roles',
  '将 coordinate operation 解析成运行时 frame 与 guide 层':
    'Resolves a coordinate operation into a runtime frame and guide layers',
  '该坐标系消费的定位角色序，用于 required-channel 与 guide-dimension 校验':
    'Position roles consumed by the coordinate, used to validate required channels and guide dimensions',
  'operation 字段与统一位置 role 之间的可选 scale binding；默认使用 role 同名字段':
    'Optional binding between operation fields and position roles; defaults to fields with the same names as the roles',
  "完整 coordinate operation schema；必须含非空 z.literal('type') 供 registry 提取注册键":
    'Complete coordinate operation schema with a nonempty literal type field used as the registry key',
  '这里暴露的是坐标系无关的能力：画布尺寸、数据取值、scale 解析、guide 下沉与 provenance。\n  definition 不应该绕过这些 helper 另建平行数据 / scale 语义':
    'Provides coordinate-independent capabilities: canvas dimensions, data access, scale resolution, guide lowering, and provenance. Definitions should use these helpers to preserve shared data and scale semantics.',
  '校验 interval / area 等依赖 baseline 的 mark 是否可安全使用当前 scale 类型（type 串，含自定义）':
    'Checks whether baseline-dependent marks such as intervals and areas can safely use the scale type, including custom types',
  '当前 plot 内所有 axis guide；definition 决定如何将其下沉到 grid / axis 层':
    'All axis guides in the current plot; the definition controls lowering into grid and axis layers',
  '把 scale operation 与数据域、屏幕 range 组合成可投影的位置 scale':
    'Combines a scale operation, data domain, and screen range into a position scale',
  为角色位置由区间边界推导的标记覆盖坐标轴刻度:
    'Overrides axis ticks for marks whose role positions are derived from interval bounds',
  '按内置坐标系语义收集定位值；会保留 interval bounds / baseline 的既有特殊域贡献':
    'Collects position values using built-in coordinate semantics, preserving interval-bound and baseline contributions to the domain',
  '按定位角色收集 mark 通道原始值；includeBaseline 用于需要把 baseline 纳入连续域的值轴':
    'Collects raw mark channel values by position role; includeBaseline adds the baseline to continuous value-axis domains',
  'guide / label 使用的基础字号': 'Base font size for guides and labels',
  '坐标轴与网格的 role 边界覆盖；空对象使用布局范围，省略时沿用最终 role range，刻度仍使用映射比例尺':
    'Role boundary overrides for axes and grids; an empty object uses layout bounds, omission uses the final role range, and ticks still use the mapping scale',
  画布高度: 'Canvas height',
  'guide title / composition label 固定间距': 'Fixed spacing for guide titles and composition labels',
  'plot layout / decoration 触发的自动预留；内置坐标系把它叠加到自动 plotArea 边距':
    'Automatic space reserved by plot layout or decorations; built-in coordinates add it to automatic plot-area margins',
  'legend 预留区域；内置坐标系用它收窄 plotArea，自定义坐标系 v1 通常保持满画布':
    'Legend reservation; built-in coordinates narrow the plot area while custom coordinates generally retain the full canvas',
  '下沉曲线坐标轴的入口，依赖 frame.roleScales 与 frame.projectRoles':
    'Curved-axis lowering using frame.roleScales and frame.projectRoles',
  '下沉直线 / 内置 guide 的通用入口': 'Shared lowering entry for straight and built-in guides',
  '用户传入的边距覆盖；自定义坐标系可选择是否消费':
    'User margin overrides; custom coordinates may choose whether to consume them',
  '当前 plot 的 mark 列表；主要用于 scale 兼容性与坐标系特定校验':
    'Marks in the current plot, primarily for scale compatibility and coordinate-specific validation',
  'overlay scope 共享的目标 plotArea；给定时坐标系仍独立训练 scale，但使用该矩形作为 range':
    'Target plot area shared by overlay scopes; coordinates still train scales independently but use this rectangle as their range',
  'provenance 上下文，透传给 guide 下沉以保留诊断来源':
    'Provenance context passed into guide lowering to retain diagnostic sources',
  '解析轴 / 网格候选刻度': 'Resolves candidate axis and grid ticks',
  '读取已注册 position scale definition 的拓扑连续性；channel scale 与未注册 type 会 fail-loud':
    'Reads the continuity of a registered position scale definition; channel scales and unregistered types fail explicitly',
  '解析某个定位角色的 scale operation；未指定 scaleName 时按数据推导默认 scale（含自定义 type）':
    'Resolves the scale operation for a position role; an omitted scaleName derives a default from the data, including custom types',
  '指定 role 的最终 range；用于 scaffold track 把局部 role 映射进 track band':
    'Final range for a role, allowing scaffold tracks to map local roles into their track band',
  '已解析的外部数据行；高级坐标系可按需读取完整数据': 'Resolved external data rows available to advanced coordinates',
  '当前 Plot 入口作用域绑定的 Core 无槽位文本块逻辑尺寸测量器；生成嵌套 Scope 覆写字体或宽度默认时需在节点上显式同步':
    'Core slotless text-block logical size measurer bound to the Plot entry scope; sync font or text-width fields explicitly on nodes if a nested Scope overrides defaults',
  画布宽度: 'Canvas width',
  'Coordinate 提供各角色的绘图区边界度量': 'Plot-area boundary metrics provided by a coordinate for each role',
  '将屏幕外缘及净空转成两端 role range 距离；循环角色返回 null，不制造接缝':
    'Converts glyph extents and clearance into distances at both ends of the role range; cyclic roles return null to avoid introducing a seam',
  支持逐点留白的轴向角色: 'Axis roles supporting per-point padding',
  '运行时坐标帧的能力契约（抽象基座）': 'Capability contract for runtime coordinate frames',
  'grammar of graphics 的 coordinate 层：scale 把值归一化后，frame 负责归一化→2D 点。\n  内置坐标系（cartesian / polar）与自定义注册坐标系都满足这一契约——内置帧是它的结构子类型，\n  带各自专属字段（如 primary/secondary scale），需要时由 providers 的 `isXxxCoordinateFrame` 守卫收窄。\n  lowering 算一次，mark / guide / locator 共享同一帧；投影函数由实现/注册 definition 提供，不进入 JSON IR。\n  `type` 保持 definition 注册的真实判别串；非有限值返回 null（跳过该点）':
    'The coordinate layer projects scale outputs to 2D points. Built-in Cartesian and polar frames and registered custom frames share this contract. Built-in frames add specialized fields and can be narrowed using provider guards. Lowering computes one frame shared by marks, guides, and locators; projection functions remain runtime capabilities outside JSON IR. The registered type discriminator is preserved, and non-finite values return null to skip the point.',
  '正交 cell → CellGeometry（可选）：实现了才支持 cell 类 mark（interval / sector / rect）':
    'Optional orthogonal cell-to-CellGeometry projection; required by interval, sector, and rectangle marks',
  'createCoordinateFrame 的可选运行时能力': 'Optional runtime capabilities for createCoordinateFrame',
  '原始角色值经 position scale 映射；支持 role-space placement 时与 projectMappedRoles 一起提供':
    'Maps raw role values through position scales; provide with projectMappedRoles for role-space placement',
  'role-space placement containment 的 coordinate 边界度量':
    'Coordinate boundary metrics for role-space placement containment',
  '正交 cell → CellGeometry；实现了才支持 cell 类 mark（interval / sector），省略 → cell 类 mark fail-loud':
    'Projects an orthogonal cell to CellGeometry; required by cell marks such as intervals and sectors, which fail explicitly when it is omitted',
  '已映射角色值投影到屏幕；支持 role-space placement 时与 mapRoles 一起提供':
    'Projects mapped role values to the screen; provide with mapRoles for role-space placement',
  映射后的角色端点沿坐标几何连接: 'Connects mapped role endpoints along coordinate geometry',
  '各角色位置 scale；供 guide 画轴。省略 → 该坐标系无轴':
    'Position scales by role for drawing axes; omission disables axes',
  '映射后角色递增的屏幕切向；提供时必须同时提供两段投影':
    'Screen tangent as a mapped role increases; requires both split projection functions',
  '坐标系解析后可用的绘图区矩形，单位是最终画布坐标': 'Resolved plot-area rectangle in final canvas coordinates',
  绘图区高度: 'Plot-area height',
  绘图区宽度: 'Plot-area width',
  '绘图区左上角 x 坐标': "x coordinate of the plot area's top-left corner",
  '绘图区左上角 y 坐标': "y coordinate of the plot area's top-left corner",
  '坐标系 definition 的解析结果': 'Resolution result of a coordinate definition',
  'frame 负责 mark 投影；plotArea 供布局 / clipping / locator 使用；gridLayers 与 axisLayers\n  是坐标系在解析阶段同步下沉出的 guide 层，避免 mark 与 guide 使用不同的临时投影状态':
    'frame projects marks; plotArea supports layout, clipping, and locators. gridLayers and axisLayers are guide layers lowered during coordinate resolution, keeping marks and guides on the same projection state.',
  'guide axis 下沉后的 IR scope 列表': 'IR scopes produced by axis-guide lowering',
  'mark / guide / locator 共用的运行时坐标帧': 'Runtime coordinate frame shared by marks, guides, and locators',
  'guide grid 下沉后的 IR scope 列表': 'IR scopes produced by grid-guide lowering',
  当前坐标系计算出的绘图区: 'Plot area computed by the current coordinate',
  '坐标 Definition 的位置 scale binding 契约': 'Position scale binding contract for a coordinate definition',
  'read 把 operation 自有字段投影为统一 role；bind 将统一 role 写回 operation 自有字段。\n  省略该契约时，Plot 默认读取和写入与 role 同名的 operation 字段':
    'read maps operation-specific fields to position roles; bind writes roles back to those fields. When omitted, Plot reads and writes operation fields with the same names as the roles.',
  '将按 role 命名的 scale 写入坐标 operation，并保留其它配置':
    'Writes role-indexed scale names into the coordinate operation while preserving other configuration',
  '从坐标 operation 读取按 role 命名的 scale': 'Reads role-indexed scale names from a coordinate operation',
  '坐标 operation 中按位置角色索引的命名 scale binding':
    'Named scale bindings indexed by position role in a coordinate operation',
  '坐标系位置角色：mark 按 frame.roles 序从 encoding 取对应通道值喂 projectRoles':
    'Coordinate position roles: marks read channel values in frame.roles order and pass them to projectRoles',
  '内置坐标系使用 x / y；自定义 CoordinateDefinition 可声明任意非空字符串角色。\n  schema 只保留 JSON 形状，角色是否被坐标系支持由 definition.roles 在 lowering 阶段校验':
    'Built-in coordinates use x and y; custom definitions may declare any nonempty role strings. Schemas retain JSON structure, while definition.roles validates supported roles during lowering.',
  '一维直线坐标系（cartesian1D）': 'One-dimensional straight-line coordinate system (cartesian1D)',
  '内置坐标系（cartesian2D | polar2D | cartesian1D | polar1D）':
    'Built-in coordinate systems: cartesian2D, polar2D, cartesian1D, and polar1D',
  '坐标系 operation（内置 ∪ 自定义 type 开放配置）':
    'Coordinate operation combining built-in and open custom configuration',
  '自定义坐标系 operation（投影由运行时 CoordinateDefinition 提供）':
    'Custom coordinate operation projected by a runtime CoordinateDefinition',
  '一维圆周坐标系（polar1D）': 'One-dimensional circular coordinate system (polar1D)',
  '二维极坐标系（polar2D）': 'Two-dimensional polar coordinate system (polar2D)',
  '按 Definition 契约把位置 scale 名称写回 coordinate operation':
    'Writes position scale names into a coordinate operation according to its definition',
  '消费原始 Source operation；自定义 hook 与默认同名字段路径直接返回类型化绑定结果，不重复解析':
    'Receives the raw Source operation and writes bindings through the custom hook or same-name fields without applying field transforms',
  '尚未应用字段转换的 Source 坐标操作': 'Source coordinate operation before field transforms',

  创建通用坐标帧: 'Creates a generic coordinate frame',
  '定义一个坐标系 definition': 'Defines a coordinate system',
  '这是坐标系扩展的唯一注册单元：schema 决定 IR 中允许的 coordinate operation，\n  roles 决定 mark 必填位置通道，resolve 把 JSON operation 解析成运行时 frame 与 guide 层。内置坐标系和\n  自定义坐标系都应通过这个对象进入 registry，避免内置白名单与扩展补丁接口分叉':
    'The shared registration unit for built-in and custom coordinates. schema defines permitted IR operations, roles defines required position channels, and resolve produces the runtime frame and guide layers.',
  '当前 helper 只做 `CoordinateDefinition` 类型约束并原样返回定义对象；保留稳定入口是为了与其它 registry API 对齐，并为后续运行时校验、默认值归一或泛型收敛预留 contract hook':
    'This helper currently enforces the CoordinateDefinition type and returns the object unchanged. Its stable entry aligns with other registry APIs and leaves room for future validation, normalization, or generic constraints.',
  '判断坐标帧是否支持 cell 类几何投影': 'Checks whether a coordinate frame supports cell geometry projection',
  'interval、reference band 等 mark 先构造逻辑 CoordinateCell，再要求 frame.projectCell 把 CoordinateCell 投成 rect / sector / contour。\n  这个 guard 只表示“能投 cell”，不表示 mark 侧一定能构造 cell；自定义 interval 仍需要 roleScales':
    'Interval and reference-band marks construct a logical CoordinateCell and require frame.projectCell to produce a rectangle, sector, or contour. This guard confirms projection support only; custom intervals still need roleScales to construct cells.',
  '按 Definition 契约读取已精确解析的 coordinate operation 的位置 scale 名称':
    'Reads position scale names from an already parsed coordinate operation according to its definition',
  '解析坐标系 registry': 'Resolves the coordinate registry',
  '内置坐标系总是先注册；用户自定义 definition 不能覆盖内置 type，也不能彼此重复。\n  返回值是一次编译使用的完整 registry，后续通过 coordinate.type 找到 definition，经由 definition.schema 解析\n  operation，并由 `resolve/coordinate` 编排 `layout` 与 `createFrame` 得到运行时坐标帧':
    'Built-ins are registered first. Custom definitions cannot replace built-in types or duplicate each other. The returned registry is used for one compile pass: `coordinate.type` selects a definition, `definition.schema` parses the operation, and `resolve/coordinate` orchestrates `layout` and `createFrame` to construct the runtime coordinate frame.',
  坐标定义及其位置角色和可选绑定钩子: 'Coordinate definition with its roles and optional binding hooks',
  已按该定义解析的坐标操作: 'Coordinate operation already parsed by this definition',
  当前定义角色上的具名比例尺绑定: 'Named scale bindings for the roles of the current definition',
  待写入的位置角色与比例尺名称: 'Position roles and scale names to write',
  保留其它配置并写入适用绑定的坐标操作:
    'Coordinate operation with applicable bindings written and other configuration preserved',
  '坐标配置 Schema、位置角色与解析能力': 'Coordinate configuration schema, position roles, and resolution capability',
  原样返回传入的定义对象: 'The supplied definition object, unchanged',
  已注册的坐标类型名称: 'Registered coordinate type name',
  投影函数接收的位置角色顺序: 'Order of position roles accepted by the projection function',
  原始角色值到屏幕位置的投影函数: 'Projection from raw role values to a screen position',
  '按需声明比例尺、分段投影与单元几何等能力': 'Optional scale, split projection, and cell geometry capabilities',
  '供图元、坐标轴与定位器共用的坐标帧': 'Coordinate frame shared by marks, axes, and locators',
  待检查的运行时坐标帧: 'Runtime coordinate frame to check',
  '是否提供可调用的 projectCell 能力': 'Whether a callable projectCell capability is available',
  '自定义坐标定义；省略时仅注册内置坐标系': 'Custom coordinate definitions; omitted to register only built-ins',
  按坐标类型索引的完整定义表: 'Complete definition registry indexed by coordinate type',
  'Schema 缺少非空字面量 type、位置角色重复或注册类型冲突':
    'The schema lacks a nonempty literal type, position roles are duplicated, or registered types conflict',
  '位置比例尺拓扑连续性（`discrete` 或 `continuous`）':
    'Topological continuity of the position scale (`discrete` or `continuous`)',
  '供引导组件格式化标签使用的刻度测量类型；自定义比例尺可省略以保留原刻度标签':
    'Tick measurement type used by guide formatters; custom scales may omit this to keep raw tick labels',
  坐标定义参与位置比例尺名称读写时的最小结构契约:
    'Minimal structural contract required from a coordinate definition to read or write position scale names',
  坐标系支持的位置角色列表: 'Position roles supported by the coordinate system',
  '校验坐标操作的 Zod schema': 'Zod schema validating the coordinate operation',
  '可选的比例尺名称读写钩子；省略时按角色同名字段读写':
    'Optional scale-name read/write hooks; falls back to same-name fields per role when omitted',
  从已解析坐标操作读取各角色的比例尺名称: 'Reads scale names per role from a parsed coordinate operation',
  将角色比例尺名称写回坐标操作: 'Writes role scale names back to a coordinate operation',
  '坐标角色两端的留白距离、净空或位置调整偏移包络度量':
    'Padding extents, clearance, or position adjustment offset envelope at both ends of a coordinate role',
  '角色数值减小一侧的外延距离、净空或最大偏移':
    'Extent, clearance, or maximum offset toward decreasing values of the role',
  '角色数值增大一侧的外延距离、净空或最大偏移':
    'Extent, clearance, or maximum offset toward increasing values of the role',
  角色定义域上端的外延距离或净空: 'Extent or clearance at the upper domain end of the role',
  坐标系逐点留白度量回调的输入上下文:
    'Input context passed to a coordinate system’s per-point domain padding measurement callback',
  当前坐标帧: 'Current coordinate frame',
  当前测量角色: 'Role currently being measured',
  按坐标角色顺序排列的最终映射位置: 'Final mapped positions ordered by coordinate roles',
  当前角色上的图元外缘半径: 'Mark outer radius along the current role',
  两端额外净空: 'Additional clearance at both ends',
  '把 definition 注册 type、roles 与 projectRoles 包成 CoordinateFrame。`type` 会保留调用方注册的真实判别值，\n  不会压成 `custom`；point/path/region 等按 `projectRoles` 投影，当 `roles.length === 2` 时 `project` 自动委托给 `projectRoles([x, y])`，否则固定返回 `null`。第四参 options 逐项声明额外能力：\n  roleScales 允许 guide / interval 构造读取 scale，mapRoles / projectMappedRoles 开启两段 position projection，\n  placementBoundary 开启 role-space containment，tangentAt 提供局部切向，projectSegment 提供坐标路径，projectCell 开启 cell 类 mark。\n  supportsPlotArea 默认开启，可显式设为 false；其它未声明的能力保持不可用并由消费方 fail-loud':
    'Wraps the registered type, roles, and projectRoles into a CoordinateFrame, preserving the actual type rather than replacing it with custom. Marks project through projectRoles; `project` delegates to `projectRoles([x, y])` when `roles.length === 2` and otherwise returns `null`. Options declare role scales, split projection, placement boundaries, tangents, coordinate paths, and cell projection. Plot-area support defaults to enabled and can be disabled explicitly; undeclared capabilities remain unavailable and consumers fail explicitly when they require them.',
  '内置 `PositionEncodingSchema` 接受从 `x` 开始的连续角色（`x`、`x/y`、`x/y/z`）；\n自定义 `CoordinateDefinition` 若需绑定其余角色，可通过自定义 `PositionChannelDefinition` 或 `scaleBinding` 接入。\n角色是否被当前坐标系支持由 `definition.roles` 在 lowering 阶段校验':
    'Built-in `PositionEncodingSchema` accepts contiguous roles starting from `x` (`x`, `x/y`, `x/y/z`). Custom `CoordinateDefinition`s that need additional roles can wire them via custom `PositionChannelDefinition` or `scaleBinding`. Whether a role is supported by the active coordinate system is validated against `definition.roles` during lowering.',
  '伴生单元投影通道名到 `projectCell` 投影参数键的映射表':
    'Map from companion cell-projection channel names to `projectCell` projection option keys',
  '该坐标系伴生注册的扩展通道（经 `encodings.channels` 或 `label.channels` 绑定，仅在本坐标系下允许使用）':
    'Companion extension channels registered by this coordinate system (bound via `encodings.channels` or `label.channels` and allowed only under this coordinate)',
  '该坐标系接受的图元 `properties.projection` 校验 Schema（内置与自定义共用同一契约）':
    'Validation schemas for mark `properties.projection` accepted by this coordinate system (shared by built-in and custom coordinates)',
  "伴生单元投影通道名到投影参数键的映射表（如 `polar2D` 为 `{ 'polar.pull': 'pull' }`）":
    "Map from companion cell-projection channel names to projection option keys (for example `{ 'polar.pull': 'pull' }` in `polar2D`)",
  '当 `PathMark` 未显式指定 `closed` 时是否默认闭合首尾':
    'Whether `PathMark` closes its endpoints by default when `closed` is omitted',
  '沿坐标几何投影有序映射角色顶点序列（可选），支持闭合回连与坐标系专属投影覆盖':
    'Project an ordered list of mapped role vertices along coordinate geometry (optional), supporting closure and coordinate-specific projection overrides',
  '是否支持沿屏幕坐标轴单调的 `monotoneX` / `monotoneY` 曲线插值；为 `false` 时回落为 `linear`':
    'Whether screen-axis monotone curves (`monotoneX` / `monotoneY`) are supported; falls back to `linear` when `false`',
  '是否支持闭合或基线闭合的 `PathMark`（`closed: true`、`closure` 或 `encodings.closure.baseline`）':
    'Whether closed or baseline-closed `PathMark` paths (`closed: true`, `closure`, or `encodings.closure.baseline`) are supported',
  '解析并校验单元级 `properties.projection`；未提供时传入 `projection` 将报错':
    'Parse and validate cell-level `properties.projection`; passing `projection` raises an error when omitted',
  '解析并校验线段/轨迹级 `properties.projection`；未提供时传入 `projection` 将报错':
    'Parse and validate segment/polyline-level `properties.projection`; passing `projection` raises an error when omitted',
  '当前坐标系接受并已校验的单元投影覆写选项（含静态 `properties.projectionOptions` 与伴生通道逐行覆盖）':
    'Validated cell projection overrides accepted by the active coordinate system (including static `properties.projectionOptions` and per-row companion channel overrides)',
  'Polar2D 单元投影覆写选项': 'Polar2D cell projection override options',
  '沿坐标几何投影有序映射角色顶点序列，支持闭合回连与坐标系专属投影覆盖':
    'Project an ordered list of mapped role vertices along coordinate geometry, supporting closure and coordinate-specific projection overrides',
  '坐标系对图元 `properties.projectionOptions` 声明的投影覆盖 Schema 契约':
    'Validation schema contract declared by a coordinate system for mark `properties.projectionOptions` overrides',
  '校验 `projectCell` 类图元（如 `interval`）的 `properties.projectionOptions`':
    'Validate `properties.projectionOptions` for `projectCell`-based marks (such as `interval`)',
  '校验 `projectSegment` / `projectPolyline` 类图元（如 `path` / `link`）的 `properties.projectionOptions`':
    'Validate `properties.projectionOptions` for `projectSegment` / `projectPolyline` marks (such as `path` and `link`)',
  坐标折线与轮廓投影选项: 'Options for coordinate polyline and contour projection',
  是否将末点回连首点闭合: 'Whether to connect the last vertex back to the first to form a closed contour',
  当前坐标系接受并已校验的轨迹投影覆写选项:
    'Validated polyline projection overrides accepted by the active coordinate system',
  坐标线段投影选项: 'Options for coordinate segment projection',
  当前坐标系接受并已校验的线段投影覆写选项:
    'Validated segment projection overrides accepted by the active coordinate system',
  '把 definition 注册 type、roles 与 projectRoles 包成 CoordinateFrame。`type` 会保留调用方注册的真实判别值，\n不会压成 `custom`；point/path/region 等按 `projectRoles` 投影，当 `roles.length === 2` 时 `project` 自动委托给 `projectRoles([x, y])`，否则固定返回 `null`。第四参 options 逐项声明额外能力：\nroleScales 允许 guide / interval 构造读取 scale，mapRoles / projectMappedRoles 开启两段 position projection，\nplacementBoundary 开启 role-space containment，tangentAt 提供局部切向，projectSegment / projectPolyline 提供坐标路径与折线投影，\nsupportsClosedPath / defaultPathClosed / supportsAxisMonotoneCurve 声明路径闭合与曲线能力，projectCell 开启 cell 类 mark。\nsupportsPlotArea 默认开启，可显式设为 false；其它未声明的能力保持不可用并由消费方 fail-loud':
    'Wraps the registered type, roles, and projectRoles into a CoordinateFrame, preserving the actual type rather than replacing it with custom. Marks project through projectRoles; `project` delegates to `projectRoles([x, y])` when `roles.length === 2` and otherwise returns `null`. Options declare role scales, split projection, placement boundaries, tangents, coordinate segment and polyline projection, closed-path and curve capabilities, and cell projection. Plot-area support defaults to enabled and can be disabled explicitly; undeclared capabilities remain unavailable and consumers fail explicitly when they require them.',
  '按需声明比例尺、分段投影、路径闭合与单元几何等能力':
    'Declare optional role scales, split/segment/polyline projection, closed-path capabilities, and cell projection',
  'Polar2D 线段与轨迹投影覆写选项': 'Polar2D segment and polyline projection override options',
  '单元投影覆写选项：内置坐标系单元投影选项或自定义坐标系开放 JSON 对象':
    'Cell projection overrides: built-in coordinate cell projection options or an open JSON object for custom coordinates',
  '线段与轨迹投影覆盖配置：内置坐标系线段投影选项或自定义坐标系开放 JSON 对象':
    'Segment and polyline projection overrides: built-in coordinate segment projection options or an open JSON object for custom coordinates',
  '内置 `PositionEncodingSchema` 接受从 `x` 开始的连续角色（`x`、`x/y`、`x/y/z`）；\n角色是否被当前坐标系支持由 `definition.roles` 在 lowering 阶段校验':
    'Built-in `PositionEncodingSchema` accepts contiguous roles starting from `x` (`x`, `x/y`, `x/y/z`). Whether a role is supported by the active coordinate system is validated against `definition.roles` during lowering.',
  数学映射在位置坐标轴上被消费时的几何与刻度策略:
    'Geometry and tick consumption policy when a mathematical scale mapping drives a positional axis',
  映射在位置空间中的连续性: 'Continuity of the mapping in positional space',
  '是否允许 interval 或闭合面积使用零基线；省略时默认允许':
    'Whether interval marks or closed areas may use a zero baseline; allowed by default when omitted',
  轴刻度的测量类型: 'Measurement type used for axis ticks',
  '发散色阶比例尺 IR，以中点为基准向高低两侧连续渐变':
    'Diverging color scale IR interpolating continuously from a midpoint toward low and high ends',
  '分位数分箱比例尺 IR，按样本分位数等量切分档位并映射离散输出':
    'Quantile binned scale IR partitioning samples into equal-count quantile bins mapped to discrete outputs',
  '等宽分箱比例尺 IR，按值域等宽切分档位并映射离散输出':
    'Quantize binned scale IR partitioning the domain into equal-width bins mapped to discrete outputs',
  '顺序色阶比例尺 IR，将连续数值单向渐变映射到色带':
    'Sequential color scale IR interpolating continuous numeric values monotonically along a color ramp',
  '阈值分箱比例尺 IR，按固定升序断点切分档位并映射离散输出':
    'Threshold binned scale IR partitioning inputs by ascending breakpoints mapped to discrete outputs',
  坐标系位置维度角色: 'Coordinate positional dimension role',
  '第一维度位置角色（笛卡尔水平轴或极坐标角向）':
    'First positional dimension role (Cartesian horizontal axis or polar angle)',
  '第二维度位置角色（笛卡尔竖直轴或极坐标径向）':
    'Second positional dimension role (Cartesian vertical axis or polar radius)',
  第三维度位置角色: 'Third positional dimension role',
  坐标系位置维度角色取值: 'Coordinate positional dimension role value',
  判断字符串是否为有效的位置维度角色: 'Checks whether a string is a valid positional dimension role',
  '坐标单元投影得到的 Core 节点几何描述': 'Core node geometry produced by projecting a coordinate cell',
  '语义锚点（供数据点锚点与定位器使用）；省略时等于 `position`':
    'Semantic anchor used by datum anchors and locators; defaults to `position` when omitted',
  '透传给 Core 节点顶层的圆角半径（若已写入 `shape.params` 则省略）':
    'Corner radius forwarded to the top-level Core node (omitted when already encoded in `shape.params`)',
  '可选节点最小尺寸布局（如闭式矩形宽高或等宽高标量）':
    'Optional minimum node size layout (such as closed-form rectangle width/height or uniform scalar size)',
  '写入 Core IRNode.position 的基准位置': 'Base position written to Core `IRNode.position`',
  '目标 Core 节点形状': 'Target Core node shape',
  '作者声明的节点圆角半径（用户坐标单位）；由投影方按产出几何形态消费':
    'Authored corner radius in user units; consumed by the projector according to the emitted geometry',
  '基于通用 `CoordinateFrame` 下沉角色坐标轴的统一入口，依赖 `frame.roleScales` 与 `frame.projectRoles`':
    'Unified entry for lowering role axes from a generic `CoordinateFrame`, using `frame.roleScales` and `frame.projectRoles`',
  '在已有坐标帧上直接下沉网格图层（可选）；未提供或返回 `undefined` 时由管线回退到完整坐标解析':
    'Optional fast path to lower grid layers directly from an existing coordinate frame; falls back to full coordinate resolution when omitted or returning `undefined`',
  '原始角色值经各角色位置比例尺映射为有限数值向量；遇到非有限值时返回 `null`':
    'Maps raw role values through their position scales into a finite numeric vector; returns `null` on non-finite values',
  '已映射角色数值向量投影为屏幕坐标；遇到非有限值时返回 `null`':
    'Projects a mapped role numeric vector to screen coordinates; returns `null` on non-finite values',
  '省略时，具备 `projectCell` 或二维坐标帧自动支持单元投影':
    'When omitted, frames with `projectCell` or 2D frames automatically support cell projection',
  '坐标帧显式提供 `projectCell` 时返回 `true`；否则在未显式禁用 `supportsCellProjection: false` 的二维坐标帧上启用默认多点采样多边形兜底':
    'Returns `true` when `projectCell` is provided, or enables the default sampled-polygon fallback on 2D frames unless `supportsCellProjection: false` is set',
  '原始角色值经各角色位置比例尺映射；支持角色空间位置调整与默认单元采样时必须提供':
    'Maps raw role values through their position scales; required for role-space placement adjustments and default cell sampling',
  '当前坐标系绘图区背景与边框的 Core 节点几何描述；省略时默认支持绘图区并回退为 `plotArea` 轴对齐矩形；设为 `null` 表示该坐标系无二维绘图区（关闭绘图区背景、边框、区域锚点与 `PathMark`）':
    'Core node geometry for the plot-area background and border; omitted defaults to the axis-aligned `plotArea` rectangle, while `null` declares no 2D plot area (disabling background, border, area anchors, and `PathMark`)',
  '将正交单元闭式或自定义投影为 Core 节点几何（可选），用于覆写默认多点采样多边形兜底':
    'Optional closed-form or custom projection from an orthogonal cell to Core node geometry, overriding the default sampled-polygon fallback',
  '退化或不可渲染单元返回 `null`': 'Returns `null` for degenerate or unrenderable cells',
  '已映射角色值投影为屏幕坐标；支持角色空间位置调整与默认单元采样时必须提供':
    'Projects mapped role values to screen coordinates; required for role-space placement adjustments and default cell sampling',
  '各角色的位置比例尺（可选），供引导组件与区间图元构造使用':
    'Optional position scales by role used by guides and interval mark construction',
  '是否支持区间单元投影；显式设为 `false` 时关闭二维默认多点采样兜底':
    'Whether orthogonal cell projection is supported; set to `false` to disable the 2D sampled-polygon fallback',
  '省略时，具备 `projectCell` 或二维 `projectMappedRoles` 的坐标帧自动支持单元投影':
    'When omitted, frames with `projectCell` or 2D `projectMappedRoles` automatically support cell projection',
  '在已有坐标帧上直接下沉网格图层的快速入口；未提供或返回 `undefined` 时回退完整坐标解析':
    'Optional fast path to lower grid layers directly from an existing frame; falls back to full coordinate resolution when omitted or returning `undefined`',
  '原始角色值经位置比例尺映射；支持角色空间位置调整与默认单元采样时须与 `projectMappedRoles` 一同提供':
    'Maps raw role values through position scales; provide together with `projectMappedRoles` for role-space placement adjustments and default cell sampling',
  '当前坐标系绘图区背景与边框的 Core 节点几何描述；省略时默认绘制 `plotArea` 轴对齐矩形':
    'Core node geometry for the plot-area background and border; defaults to the axis-aligned `plotArea` rectangle when omitted',
  '正交单元到 Core 节点几何的闭式或自定义投影覆写；省略时对二维 `projectMappedRoles` 坐标帧启用默认多点采样兜底':
    'Optional closed-form or custom cell projection override; when omitted, 2D frames with `projectMappedRoles` use the default sampled-polygon fallback',
  '已映射角色值投影到屏幕；支持角色空间位置调整与默认单元采样时须与 `mapRoles` 一同提供':
    'Projects mapped role values to the screen; provide together with `mapRoles` for role-space placement adjustments and default cell sampling',
  '各角色位置比例尺，供引导组件与区间图元构造使用；省略表示该坐标系不绘制坐标轴':
    'Position scales by role for guides and interval marks; omission disables axis drawing',
  '是否支持正交单元投影；显式设为 `false` 时关闭二维默认多点采样兜底':
    'Whether orthogonal cell projection is supported; set to `false` to disable the 2D sampled-polygon fallback',
  在已有坐标帧上直接下沉网格图层时提供的上下文:
    'Context passed when lowering grid layers directly from an existing coordinate frame',
  需要下沉网格的坐标轴引导配置列表: 'Axis guides whose grids should be lowered',
  可选的角色引导范围覆盖: 'Optional role guide range overrides',
  当前作用域内的图元列表: 'Marks in the current coordinate scope',
  可选数据来源追踪上下文: 'Optional provenance tracking context',
  '曲线边默认细分插值点数（不含起止端点）':
    'Default number of interior subdivision sample points along a curved edge (excluding endpoints)',
  判断坐标帧是否支持正交单元投影: 'Checks whether a coordinate frame supports orthogonal cell projection',
  '坐标帧显式提供 `projectCell` 时返回 `true`；否则在未显式禁用 `supportsCellProjection: false` 且为具备 `projectMappedRoles` 的二维坐标帧时，启用默认多点采样多边形兜底':
    'Returns `true` when `projectCell` is provided, or when `supportsCellProjection` is not `false` and the frame is 2D with `projectMappedRoles` (enabling the default sampled-polygon fallback)',
  '是否可通过 `projectCoordinateCell` 将 `CoordinateCell` 投影为 `CellGeometry`':
    'Whether `CoordinateCell` can be projected into `CellGeometry` via `projectCoordinateCell`',
  '将正交单元投影为 Core 节点几何描述': 'Projects an orthogonal cell into Core node geometry',
  "优先调用坐标帧自带的闭式或自定义 `projectCell`；未提供时，对满足 `canProjectCell` 的二维坐标帧使用 `densifyCellContour` 按四边采样生成闭合 `contour` 多边形（`mode: 'screen'` 直连四角并透传 `cornerRadius`，`mode: 'coordinate'` 按 `DEFAULT_CURVE_SAMPLES` 沿边采样并在逻辑角点按折线弧长退让生成圆角）":
    "Prefers the frame's closed-form or custom `projectCell`; otherwise, for 2D frames satisfying `canProjectCell`, samples the four edges via `densifyCellContour` into a closed `contour` polygon (`mode: 'screen'` connects the four corners directly and forwards `cornerRadius`; `mode: 'coordinate'` samples edges using `DEFAULT_CURVE_SAMPLES` and fillets the logical corners by arc-length retreat)",
  当前运行时坐标帧: 'Active runtime coordinate frame',
  角色输出空间中的正交单元: 'Orthogonal cell in role output space',
  '可选的投影空间模式、坐标系投影选项与圆角参数':
    'Optional projection mode, coordinate projection overrides, and corner radius',
  '投影后的 Core 节点几何描述；单元退化或不可渲染时返回 `null`':
    'Projected Core node geometry, or `null` when the cell is degenerate or unrenderable',
  '当坐标帧不支持单元投影或 `cell` 缺少所需角色区间时抛出':
    'Throws when the frame does not support cell projection or `cell` is missing required role intervals',
  '按需声明比例尺、分段投影、路径闭合、单元投影与网格下沉等能力':
    'Declare optional role scales, split/segment/polyline projection, closed-path capabilities, cell projection, and grid lowering',
  '外层轴溢出收敛的最大轮数（提供时注册阶段即校验须为有限正整数）；仅在提供 `refineAxisReserve` 时生效，省略时默认 `3`':
    'Maximum outer axis-overflow convergence passes (validated eagerly at registration as a finite positive integer when provided); applies only when `refineAxisReserve` is provided, defaulting to `3`',
  '泛型擦除后的可选轴溢出收敛回算钩子；调用前必须先用 `schema` 收窄 `operation`':
    'Optional axis-overflow reserve refinement hook with generic type erased; narrow `operation` with `schema` before invocation',
  在已有坐标帧上直接下沉坐标轴图层时提供的上下文:
    'Context provided when lowering axis layers directly on an existing coordinate frame',
  '按角色覆盖的自定义刻度（如区间边界推导出的刻度）':
    'Custom ticks overridden per role (for example, ticks derived from interval bounds)',
  引导标签与标题使用的基础字号: 'Base font size used for guide labels and titles',
  '可选的角色引导范围覆盖；空对象表示回退布局范围，省略时沿用当前比例尺范围':
    'Optional role guide range overrides; an empty object falls back to layout ranges, and omission uses the active scale ranges',
  需要下沉的坐标轴引导配置列表: 'Axis guides to lower',
  坐标轴标题与刻度标签之间的固定间距: 'Fixed spacing between axis titles and tick labels',
  '当前 Plot 入口作用域绑定的 Core 文本块逻辑尺寸测量器':
    'Core logical text-block size measurer bound to the active Plot entry scope',
  '外层轴溢出收敛轮次传给 `CoordinateDefinition.refineAxisReserve` 的上下文':
    'Context passed to `CoordinateDefinition.refineAxisReserve` during each outer axis-overflow convergence pass',
  '当前轮次下沉得到的坐标轴图层（与 `guides` 一一对应，空轴为 `null`）':
    'Axis layers lowered in the current pass (aligned one-to-one with `guides`, with `null` for empty axes)',
  按角色覆盖的自定义刻度: 'Custom ticks overridden per role',
  当前轮次已解析的坐标帧: 'Coordinate frame resolved in the current pass',
  当前轮次参与布局的坐标轴配置列表: 'Axis guides participating in layout for the current pass',
  当前轮次已解析的绘图区: 'Plot area resolved in the current pass',
  解析轴候选刻度: 'Resolves candidate axis ticks',
  '按 guide density 从候选刻度中筛出可见刻度': 'Filters candidate ticks into visible ticks by guide density',
  'Core 文本块逻辑尺寸测量器': 'Core logical text-block size measurer',
  '根据当前轮次已下沉的坐标轴计算还需追加的四边留白；返回 `null` 表示已收敛':
    'Computes additional four-sided reserve from the current pass’s lowered axes; returns `null` when converged',
  '将 coordinate operation 单遍解析为运行时 `frame` 与 `plotArea`':
    'Resolves a coordinate operation in a single pass into a runtime `frame` and `plotArea`',
  '当前 plot 内参与初始留白估算的 axis guide（只读）':
    'Read-only axis guides in the current plot used for initial reserve estimation',
  '暴露坐标系无关的画布尺寸、预留边距、数据收集、比例尺解析与刻度求解能力':
    'Exposes coordinate-agnostic canvas dimensions, reserved margins, data collection, scale resolution, and tick resolution helpers',
  '合并图例、布局装饰与外层轴溢出收敛后的四边预留；内置坐标系将其叠加到绘图区留白，自定义坐标系可按需消费':
    'Combined four-sided reserve from legends, layout decorations, and outer axis-overflow convergence; built-in coordinates add it to plot-area margins, and custom coordinates may consume it as needed',
  '按定位角色收集 mark 通道原始值；`includeBaseline` 用于需要把 baseline 纳入连续域的值轴':
    'Collects raw mark channel values by position role; `includeBaseline` includes baseline values in continuous value domains',
  '校验当前作用域内依赖 baseline 的图元（如 interval / area）是否可安全使用指定 scale 类型':
    'Checks whether baseline-dependent marks in the active scope (such as intervals and areas) can safely use the specified scale type',
  '这是坐标系扩展的唯一注册单元：schema 决定 IR 中允许的 coordinate operation，\n  roles 决定 mark 必填位置通道，resolve 把 JSON operation 解析成运行时 frame 与 plotArea。内置坐标系和\n  自定义坐标系都应通过这个对象进入 registry，避免内置白名单与扩展补丁接口分叉':
    'The sole registration unit for coordinate extensions: `schema` validates JSON coordinate operations, `roles` defines required mark position channels, and `resolve` turns a JSON operation into a runtime frame and `plotArea`. Both built-in and custom coordinates enter the registry through this contract to avoid split built-in/custom paths',
  '传入非空局部映射（如 `{ x: [...] }`）时未列角色回退布局范围，空对象全部回退布局范围，省略时沿用当前比例尺范围；刻度位置仍由当前映射比例尺决定，`polar1D` 与通用曲轴回退忽略该覆盖':
    'Partial overrides (such as `{ x: [...] }`) fall back to layout ranges for omitted roles, an empty object falls back to layout ranges for all roles, and omission uses active scale ranges; tick positions still use active mapping scales, and `polar1D` and generic curved-axis fallback ignore this override',
  '传入非空局部映射（如 `{ x: [...] }`）时未列角色回退布局范围，空对象全部回退布局范围，省略时沿用当前比例尺范围；刻度位置仍由当前映射比例尺决定，`polar1D` 忽略该覆盖':
    'Partial overrides (such as `{ x: [...] }`) fall back to layout ranges for omitted roles, an empty object falls back to layout ranges for all roles, and omission uses active scale ranges; tick positions still use active mapping scales, and `polar1D` ignores this override',
  '在已有坐标帧上直接下沉坐标轴图层（可选）': 'Optional frame-level axis lowering',
  '须按 `context.guides` 原顺序返回等长数组，空轴保留 `null` 槽位（供外层 `refineAxisReserve` 按下标对齐消费）；省略时回退通用曲轴下沉':
    'Must return an array aligned one-to-one with `context.guides` in original order, keeping `null` slots for empty axes (so outer `refineAxisReserve` matches by index); falls back to generic curved axes when omitted',
  '在已有坐标帧上直接下沉网格图层（可选）': 'Optional frame-level grid lowering',
  '省略时，若作者显式开启并派发到当前帧的 `guide.grid` 将报错（主题默认网格不会触发报错）':
    'When omitted, an author-explicit `guide.grid` dispatched to this frame throws (theme-default grids do not throw)',
  '在已有坐标帧上直接下沉坐标轴图层的可选能力；须按 `guides` 原顺序返回等长数组，空轴保留 `null` 槽位；省略时回退通用曲轴':
    'Optional capability to lower axis layers directly on the frame; must return an array aligned one-to-one with `guides` keeping `null` for empty axes, falling back to generic curved axes when omitted',
  '在已有坐标帧上直接下沉网格图层的可选能力；省略时若作者显式开启并派发到当前帧的 `guide.grid` 将报错':
    'Optional capability to lower grid layers directly on the frame; throws when omitted and an author-explicit `guide.grid` dispatches to this frame',
  '仅包含空间求解产物：`frame` 负责图元投影与可选轴/网格下沉，`plotArea` 供布局、裁切与定位器使用':
    'Contains only spatial resolution outputs: `frame` handles mark projection and optional axis/grid lowering, and `plotArea` feeds layout, clipping, and locators',
  'mark、guide 与 locator 共用的运行时坐标帧': 'Runtime coordinate frame shared by marks, guides, and locators',
  创建运行时坐标帧: 'Creates a runtime coordinate frame',
  '保留注册的真实 `type`，当 `roles.length === 2` 时自动将 `project` 委托给 `projectRoles([x, y])`（否则返回 `null`），并按 `options` 挂载可选投影与引导能力；未声明的能力保持不可用并由消费方显式报错':
    'Preserves the registered `type`, delegates `project` to `projectRoles([x, y])` when `roles.length === 2` (otherwise returns `null`), and attaches optional projection and guide capabilities from `options`; undeclared capabilities remain unavailable and fail explicitly when required',
  '可选的坐标帧能力配置，详见 `CoordinateFrameOptions`':
    'Optional coordinate frame capability configuration; see `CoordinateFrameOptions`',
  '供图元、引导组件与定位器共用的坐标帧': 'Coordinate frame shared by marks, guides, and locators',
  '坐标空间中的二维几何曲线（不耦合 Core Path/Scope，供轴基线与网格线共享）':
    '2D geometric curve in coordinate space (decoupled from Core Path/Scope and shared by axis baselines and grid lines)',
  折线或直线段: 'Polyline or straight segment',
  '有序屏幕顶点序列（至少 2 个有限点）': 'Ordered screen-space vertices (at least 2 finite points)',
  '是否闭合回连首点；省略为 `false`': 'Whether to connect the last vertex back to the first; defaults to `false`',
  完整圆周: 'Complete circle',
  圆心屏幕坐标: 'Screen coordinates of the circle center',
  '圆周半径（正有限数）': 'Circle radius (positive finite number)',
  圆弧段: 'Circular arc segment',
  '圆弧半径（正有限数）': 'Arc radius (positive finite number)',
  '起始角度（度，屏幕 `0° = +x`，顺时针向 `+y`）': 'Start angle in degrees (screen `0° = +x`, clockwise toward `+y`)',
  '终止角度（度）': 'End angle in degrees',
  坐标轴基线布局: 'Axis baseline layout',
  轴基线几何曲线: 'Geometric curve of the axis baseline',
  '可选端点箭头样式（复用 Core `IRPathArrow` 值原子；仅支持箭头的坐标系产出）':
    'Optional endpoint arrow style (reusing Core `IRPathArrow` value atom; emitted only by coordinates that support arrows)',
  单个形状刻度标记的几何位姿: 'Geometric pose of a single shaped tick mark',
  刻度基点屏幕坐标: 'Screen coordinates of the tick anchor point',
  指向刻度外侧的屏幕单位法向量: 'Screen-space unit normal pointing outward along the tick',
  沿坐标轴方向的屏幕单位切向量: 'Screen-space unit tangent along the axis direction',
  '单个已排布的坐标轴文本项（供刻度标签与轴标题共享，同时服务溢出收敛与下沉）':
    'Positioned axis text item shared by tick labels and axis titles for both overflow convergence and lowering',
  '文本内容（复用 Core `IRTextBlock` 值原子）': 'Text content (reusing Core `IRTextBlock` value atom)',
  文本锚点屏幕坐标: 'Screen coordinates of the text anchor',
  '未旋转文本块逻辑尺寸（复用 Core `TextBlockMetrics`；由布局阶段测定，供溢出收敛直接复用）':
    'Unrotated logical text-block metrics (reusing Core `TextBlockMetrics`; measured during layout and reused directly by overflow convergence)',
  '顺时针旋转角度（度）；省略表示 `0°`': 'Clockwise rotation angle in degrees; defaults to `0°`',
  '文本水平对齐方式（复用 Core `NodeTextAlign` 值原子）；省略按居中处理':
    'Horizontal text alignment (reusing Core `NodeTextAlign` value atom); defaults to center',
  '可选样式覆写；省略时由下沉阶段从对应 `IRPlotAxisGuide` 部件继承':
    'Optional style override; inherits from the corresponding `IRPlotAxisGuide` part during lowering when omitted',
  '单条坐标轴的纯领域几何布局结果（不含 Core Scope/Node/Path 与溯源字段）':
    'Pure domain geometric layout for a single axis (excluding Core Scope/Node/Path and provenance fields)',
  '坐标轴基线布局；关闭基线或无基线时省略': 'Axis baseline layout; omitted when the axis line is disabled or absent',
  '线段刻度集合（每项为 `[起点, 终点]` 屏幕坐标）':
    'Line tick segments (each item is a `[start, end]` pair in screen coordinates)',
  '形状刻度位姿集合（由下沉阶段按 `guide.ticks.mark` 实例化）':
    'Shaped tick poses instantiated from `guide.ticks.mark` during lowering',
  '已完成旋转、避让与边界处理的刻度标签布局列表':
    'Tick label layouts after rotation, collision avoidance, and boundary handling',
  '已定位的坐标轴标题布局；未声明标题时省略': 'Positioned axis title layout; omitted when no title is declared',
  '坐标轴几何布局上下文（不含溯源等下沉期字段）':
    'Axis geometric layout context (excluding lowering-time fields such as provenance)',
  待布局的坐标轴引导配置列表: 'Axis guide configurations to lay out',
  可选的角色视觉跨度范围覆盖: 'Optional visual span range overrides per role',
  '显式给出的角色以该范围决定轴线跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围；刻度位置仍由当前映射比例尺决定':
    'Listed roles use these ranges for axis span, while omitted roles or an omitted object fall back to the coordinate system’s own layout ranges; tick positions still come from the active mapping scales',
  单条网格线的几何投影上下文: 'Geometric projection context for a single grid line',
  网格线对应的坐标位置角色: 'Coordinate position role of the grid line',
  网格线在该角色输出空间中的投影坐标值: 'Projected coordinate value of the grid line in the role’s output space',
  '显式给出的角色以该范围决定网格跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围':
    'Listed roles use these ranges for grid span, while omitted roles or an omitted object fall back to the coordinate system’s own layout ranges',
  '坐标系提供的空间引导几何能力（仅产出纯领域轴布局与网格曲线，不产出 Core IR）':
    'Spatial guide geometry capability provided by a coordinate system (outputs pure domain axis layouts and grid curves without Core IR)',
  '按当前坐标系几何计算坐标轴布局（可选）': 'Computes axis layouts in the active coordinate geometry (optional)',
  '须按 `context.guides` 原顺序返回等长数组，空轴保留 `null` 槽位；省略时回退通用曲轴布局':
    'Must return an array matching `context.guides` length and order, keeping `null` slots for empty axes; falls back to generic curved axis layout when omitted',
  '将单条网格线投影为几何曲线（可选）': 'Projects a single grid line as a geometric curve (optional)',
  '返回 `null` 表示该位置无可绘网格线；省略时，若作者显式启用并派发到当前帧的 `guide.grid` 将 fail-loud':
    'Returns `null` when no drawable grid line exists at this coordinate; when omitted, an author-explicit `guide.grid` dispatched to this frame fails loudly',
  '内置坐标系与自定义注册坐标系均实现此统一纯空间接口；每轮布局收敛构造独立不可变帧，收敛后的最终帧供图元、引导几何、位置调整与定位器共享；遇到非有限输入时投影返回 `null`':
    'Unified pure-spatial contract implemented by both built-in and custom registered coordinates; each layout convergence pass constructs an independent immutable frame, and the converged final frame is shared by marks, guide geometry, position adjustments, and locators; projection returns `null` for non-finite inputs',
  '通用曲轴沿当前角色的刻度采样，其他角色固定在各自的首个刻度，缺少对应比例尺时取零。省略此表时不绘制通用曲轴':
    'Generic curved axes sample ticks along the active role while anchoring other roles at their first tick (or zero if no scale exists); omitting this table disables generic curved axes',
  '`frame` 提供纯空间投影能力，`plotArea` 供布局、裁切与定位器使用，可选 `guides` 提供坐标轴布局与网格曲线投影能力':
    '`frame` provides pure spatial projection, `plotArea` feeds layout, clipping, and locators, and optional `guides` provides axis layout and grid curve projection',
  'mark、位置调整与定位器共用的纯空间坐标帧':
    'Pure spatial coordinate frame shared by marks, position adjustments, and locators',
  '可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，显式网格按无网格能力报错':
    'Optional coordinate-specific spatial guide geometry capability; omitting it falls back to generic curved axes for axis layout and fails on explicit grid requests',
  当前轮次已解析的纯空间坐标帧: 'Pure spatial coordinate frame resolved in the current pass',
  '当前轮次计算出的坐标轴布局结果（与 `guides` 一一对应，空轴为 `null`）':
    'Axis layouts computed in the current pass (aligned one-to-one with `guides`, with `null` for empty axes)',
  '根据当前轮次已布局的坐标轴计算还需追加的四边留白；返回 `null` 表示已收敛':
    'Computes additional four-sided reserve from the current pass’s laid-out axes; returns `null` when converged',
  '将 coordinate operation 单遍解析为运行时 `frame`、`plotArea` 与可选 `guides` 几何能力':
    'Resolves a coordinate operation in a single pass into a runtime `frame`, `plotArea`, and optional `guides` geometry capability',
  '保留注册的真实 `type`，当 `roles.length === 2` 时自动将 `project` 委托给 `projectRoles([x, y])`（否则返回 `null`），并按 `options` 挂载可选空间投影能力；未声明的能力保持不可用并由消费方显式报错':
    'Preserves the registered `type`, delegates `project` to `projectRoles([x, y])` when `roles.length === 2` (otherwise returns `null`), and attaches optional spatial projection capabilities from `options`; undeclared capabilities remain unavailable and fail explicitly when required',
  '可选的坐标帧空间能力配置，详见 `CoordinateFrameOptions`':
    'Optional spatial capability configuration for the coordinate frame; see `CoordinateFrameOptions`',
  '供图元、引导几何、位置调整与定位器共用的纯空间坐标帧':
    'Pure spatial coordinate frame shared by marks, guide geometry, position adjustments, and locators',
  '文本块中心屏幕坐标（与 Core 节点默认居中定位一致）':
    'Screen coordinates of the text-block center (matching Core’s default centered node placement)',
  "文本块内水平对齐方式（复用 Core `NodeTextAlign` 值原子）；省略按 `'center'` 处理":
    "Horizontal alignment within the text block (reusing Core `NodeTextAlign` value atom); defaults to `'center'` when omitted",
  '可选样式覆写（不含 `textAlign`，对齐统一由顶层 `textAlign` 表达）；省略时由下沉阶段从对应 `IRPlotAxisGuide` 部件继承':
    'Optional style override (excluding `textAlign`, which is expressed solely by the top-level `textAlign` field); inherits from the corresponding `IRPlotAxisGuide` part during lowering when omitted',
  待规范化的坐标位置角色: 'Coordinate position role to normalize',
  批量位置唯一性校验使用的规范角色名: 'Canonical role name used for batch placement uniqueness validation',
  '坐标轴几何布局上下文（含轴配置列表、字号、测量器与可选跨度覆盖）':
    'Axis geometric layout context (containing guides, font size, text measurer, and optional span overrides)',
  '与 `context.guides` 等长且一一对应的轴布局数组，空轴位置为 `null`':
    'Axis layout array aligned one-to-one with `context.guides`, with `null` slots for empty axes',
  '轴基线二维几何路径命令（复用 Core `PathCommand` 纯几何原语）':
    '2D geometric path commands for the axis baseline (reusing Core `PathCommand` primitives)',
  '坐标系提供的空间引导几何能力（仅产出纯领域轴布局与网格路径命令，不产出 Core 场景树 IR）':
    'Spatial guide geometry capability provided by a coordinate system (outputs pure domain axis layouts and grid path commands without Core scene-tree IR)',
  '将单条网格线投影为 Core `PathCommand` 二维几何路径（可选）':
    'Projects a single grid line into Core `PathCommand` 2D geometry (optional)',
  '设为 `null` 表示该坐标系显式不绘制网格（如一维直线轴），在刻度解析前静默跳过；省略（`undefined`）时，满足 `canProjectSegment` 的二维坐标系自动启用正交参数采样拟合兜底，一维或三维及以上坐标系在作者显式启用 `guide.grid` 时 fail-loud；提供函数时返回 `null` 表示该位置无可绘网格线':
    'Set to `null` to opt out of grid lines before tick resolution (such as 1D straight axes); when omitted (`undefined`), 2D coordinates satisfying `canProjectSegment` automatically fall back to orthogonal parameter sampling and curve fitting, while 1D or 3D+ coordinates fail loudly when `guide.grid` is author-explicit; a callback returning `null` skips that individual line',
  '单条网格线的角色、输出空间投影坐标与可选跨度覆盖':
    'Role, projected output-space coordinate, and optional span overrides for a single grid line',
  '网格线二维几何路径命令；该位置无可绘网格线时返回 `null`':
    '2D geometric path commands for the grid line, or `null` when no drawable line exists at this coordinate',
  '是否支持任意维度映射空间线段与折线投影（含二维默认正交网格兜底）；显式设为 `false` 时关闭默认采样拟合兜底':
    'Whether arbitrary-dimensional mapped-space segment and polyline projection (including 2D default orthogonal grids) is supported; set to `false` to disable the default sampling-and-fitting fallback',
  '省略时自动启用默认线段/折线投影': 'Enables default segment and polyline projection when omitted',
  '坐标帧显式提供 `projectSegment` 时返回 `true`；否则在未显式禁用 `supportsSegmentProjection: false` 时启用默认参数采样与曲线拟合兜底':
    'Returns `true` when `projectSegment` is provided, or enables default parameter sampling and curve fitting unless `supportsSegmentProjection: false` is set',
  '省略时，具备 `projectSegment` 或 `projectMappedRoles` 的坐标帧自动支持默认线段/折线投影':
    'When omitted, frames with `projectSegment` or `projectMappedRoles` automatically support default segment/polyline projection',
  '沿坐标几何连接两个已映射角色端点并输出 Core `PathCommand` 曲线（可选），用于覆写默认采样拟合；无法投影时返回 `null`':
    'Connects two mapped role endpoints along coordinate geometry as Core `PathCommand` curves (optional), overriding default sampling and fitting; returns `null` when projection fails',
  '沿坐标几何投影有序映射角色顶点序列并输出 Core `PathCommand` 曲线（可选），支持闭合回连与坐标系专属投影覆盖；退化或不可投影时返回 `null`':
    'Projects an ordered sequence of mapped role vertices along coordinate geometry as Core `PathCommand` curves (optional), supporting closure and coordinate-specific overrides; returns `null` when degenerate or unprojectable',
  坐标曲线采样与拟合选项: 'Options for coordinate curve sampling and fitting',
  '起止端点之间的内部采样点数（`0` 到 `256` 之间的整数）':
    'Number of interior sample points between endpoints (integer between `0` and `256`)',
  "采样点列的拟合策略：`'smooth'` 在非共线时用向心 Catmull-Rom 拟合为 `cubic` 贝塞尔链、共线时折叠为单段 `line`；`'polyline'` 直接输出折线 `line` 序列":
    "Fitting strategy for sampled points: `'smooth'` fits non-collinear samples into centripetal Catmull-Rom `cubic` chains and collapses collinear monotonic samples into a single `line`; `'polyline'` emits `line` segments directly",
  '是否按周期闭合环拟合（首尾使用循环切向并追加 `close` 命令）':
    'Whether to fit as a periodic closed loop (wrapping endpoint tangents and appending `close`)',
  '沿参数区间 `[0, 1]` 采样投影函数并生成 Core `PathCommand` 曲线序列':
    'Samples a projection function over `[0, 1]` and generates Core `PathCommand` curves',
  '遇中间非有限或 `null` 采样点时按连续有效段切分独立开放子路径而不跨空洞连弦；有效段不足 2 点或退化为单点时返回 `null`；开放单调共线段自动折叠为单段 `line`，非共线段默认以向心 Catmull-Rom 拟合为 `cubic` 链':
    'Splits interior non-finite or `null` samples into separate open subpaths without bridging gaps; returns `null` when no valid run has at least 2 distinct points; collapses open monotonic collinear runs into a single `line` and otherwise fits centripetal Catmull-Rom `cubic` chains by default',
  '接收归一化参数 `t ∈ [0, 1]` 并返回屏幕坐标或 `null` 的采样函数':
    'Sampling callback receiving normalized parameter `t ∈ [0, 1]` and returning a screen point or `null`',
  '可选内部采样数、拟合策略与周期闭合标志': 'Optional sample count, fitting strategy, and periodic closure flag',
  'Core `PathCommand` 序列；无可绘几何时返回 `null`':
    'Core `PathCommand` sequence, or `null` when no drawable geometry is produced',
  '当 `options.samples` 不是 `0..256` 范围内的整数时抛出':
    'Throws when `options.samples` is not an integer between `0` and `256`',
  判断坐标帧是否支持任意维度映射空间线段投影:
    'Checks whether a coordinate frame supports arbitrary-dimensional mapped-space segment projection',
  '坐标帧显式提供 `projectSegment` 时返回 `true`；否则在未显式禁用 `supportsSegmentProjection: false` 且具备 `projectMappedRoles` 时启用默认参数采样与曲线拟合兜底':
    'Returns `true` when `projectSegment` is provided, or when `supportsSegmentProjection` is not `false` and `projectMappedRoles` is available (enabling default parameter sampling and curve fitting)',
  '是否可通过 `projectCoordinateSegment` 投影映射角色空间线段':
    'Whether mapped role-space segments can be projected via `projectCoordinateSegment`',
  '将任意维度映射角色空间线段 `from → to` 投影为 Core `PathCommand` 序列':
    'Projects an arbitrary-dimensional mapped role-space segment `from → to` into Core `PathCommand` curves',
  '优先调用坐标帧自带的闭式或自定义 `projectSegment`；未提供时对满足 `canProjectSegment` 的坐标帧执行线性参数插值采样，共线时自动折叠为单段 `line`，非共线时以向心 Catmull-Rom 拟合为平滑 `cubic` 链':
    'Prefers the frame’s closed-form or custom `projectSegment`; otherwise linearly samples `projectPoint`, collapsing collinear monotonic curves into a single `line` and fitting curved segments into smooth centripetal Catmull-Rom `cubic` chains',
  '映射角色空间中的单段线段（起止端点向量长度须与 `frame.roles` 一致），供 `projectSegment` 投影为 Core `PathCommand` 曲线':
    'Single segment in mapped role space (endpoint vector lengths must match `frame.roles`), projected to Core `PathCommand` curves by `projectSegment`',
  '起止映射角色向量对象（`from` / `to` 长度须与 `frame.roles` 一致）':
    'Segment endpoints in mapped role space (`from` and `to` lengths must match `frame.roles`)',
  '起点映射角色向量（长度须与 `frame.roles` 一致）': 'Start mapped role vector (length must match `frame.roles`)',
  '终点映射角色向量（长度须与 `frame.roles` 一致）': 'End mapped role vector (length must match `frame.roles`)',
  可选坐标系线段投影覆盖参数: 'Optional coordinate-specific segment projection override options',
  '投影后的 Core `PathCommand` 序列；维度不匹配、端点不可投影或退化时返回 `null`':
    'Projected Core `PathCommand` sequence, or `null` on dimension mismatch, unprojectable endpoints, or degenerate geometry',
  当坐标帧不支持线段投影时抛出: 'Throws when the coordinate frame does not support segment projection',
  判断坐标帧是否支持折线投影: 'Checks whether a coordinate frame supports polyline projection',
  '坐标帧显式提供 `projectPolyline` 或满足 `canProjectSegment` 时返回 `true`':
    'Returns `true` when `projectPolyline` is provided or `canProjectSegment` holds',
  '是否可通过 `projectCoordinatePolyline` 投影有序映射角色顶点序列':
    'Whether ordered mapped role vertices can be projected via `projectCoordinatePolyline`',
  '将任意维度映射角色空间有序顶点序列投影为连续 Core `PathCommand` 序列':
    'Projects an ordered sequence of arbitrary-dimensional mapped role vertices into continuous Core `PathCommand` curves',
  '优先调用坐标帧自带的 `projectPolyline`；未提供时逐段委托 `projectCoordinateSegment` 并将各段首尾无缝拼接为连续子路径，`options.closed` 为 `true` 时闭合回连首点并追加 `close`':
    'Prefers the frame’s `projectPolyline`; otherwise delegates each consecutive segment to `projectCoordinateSegment` and stitches them into continuous subpaths, connecting the last vertex back to the first and appending `close` when `options.closed` is `true`',
  有序映射角色顶点序列: 'Ordered sequence of mapped role vertices',
  可选闭合标志与坐标系投影覆盖参数: 'Optional closure flag and coordinate-specific projection override options',
  '投影后的 Core `PathCommand` 序列；顶点不足 2 个或无可绘段时返回 `null`':
    'Projected Core `PathCommand` sequence, or `null` when fewer than 2 vertices or no drawable segments exist',
  当坐标帧不支持折线投影时抛出: 'Throws when the coordinate frame does not support polyline projection',
  判断坐标系是否具备网格线投影能力: 'Checks whether a coordinate system can project grid lines',
  '`guides.projectGridLine === null` 返回 `false`；提供函数时返回 `true`；省略时对满足 `canProjectSegment` 的二维坐标帧返回 `true`':
    'Returns `false` when `guides.projectGridLine === null`, `true` when a callback is provided, and `true` when omitted on a 2D frame satisfying `canProjectSegment`',
  可选的坐标系空间引导几何能力: 'Optional spatial guide geometry capability of the coordinate system',
  '是否可通过 `projectCoordinateGridLine` 投影单条网格线':
    'Whether individual grid lines can be projected via `projectCoordinateGridLine`',
  '将单条网格线投影为 Core `PathCommand` 序列': 'Projects a single grid line into Core `PathCommand` curves',
  '按四级优先级调度：`guides.projectGridLine === null` 直接返回 `null`；提供函数时直接调用；省略时对满足 `canProjectSegment` 的二维坐标帧固定 `context.role` 并沿唯一正交角色跨度投影（优先继承 `frame.projectSegment`，循环正交角色自动周期闭合）；不支持时抛出 `RetikzPlotError`':
    'Dispatches in 4-level precedence: returns `null` when `guides.projectGridLine === null`; invokes the callback when provided; when omitted on a 2D frame satisfying `canProjectSegment`, holds `context.role` constant and projects along the orthogonal role span (preferring `frame.projectSegment` and auto-closing cyclic orthogonal roles); throws `RetikzPlotError` otherwise',
  '网格线 Core `PathCommand` 序列；该位置无可绘网格线或缺少正交跨度时返回 `null`':
    'Core `PathCommand` sequence for the grid line, or `null` when unprojectable or missing orthogonal span',
  当坐标系不具备网格线投影能力时抛出: 'Throws when the coordinate system does not support grid line projection',
  '可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，二维满足 `canProjectSegment` 的坐标系自动启用默认正交网格投影，其余维度在作者显式启用网格时报错':
    'Optional coordinate-specific spatial guide geometry capability; omitting it falls back to generic curved axes for axis layout, enables default orthogonal grid projection on 2D frames satisfying `canProjectSegment`, and fails on explicit grid requests in other dimensions',
  '保留注册的真实 `type`，按 `options` 挂载可选空间投影能力；提供 `projectMappedRoles` 时自动获得任意维度默认曲线与二维默认单元采样兜底（可显式设为 `false` 关闭），其余未声明能力保持不可用并由消费方显式报错':
    'Preserves the registered `type` and attaches optional spatial projection capabilities from `options`; providing `projectMappedRoles` automatically enables arbitrary-dimensional default curve projection and 2D default cell sampling (each opt-out via `false`), while other undeclared capabilities remain unavailable and fail explicitly when required',
  "采样点列的拟合策略：`'smooth'` 在开放单调共线时折叠为单段 `line`、非共线时用向心 Catmull-Rom 拟合为 `cubic` 贝塞尔链；`'polyline'` 直接输出全部采样点的折线 `line` 序列":
    "Fitting strategy for sampled points: `'smooth'` collapses open monotonic collinear runs into a single `line` and fits non-collinear runs into centripetal Catmull-Rom `cubic` chains; `'polyline'` emits `line` segments through all sampled points directly",
  "遇中间非有限或 `null` 采样点时按连续有效段切分独立开放子路径而不跨空洞连弦；有效段不足 2 点或退化为单点时返回 `null`；`'smooth'` 模式下开放单调共线段自动折叠为单段 `line`，非共线段以向心 Catmull-Rom 拟合为 `cubic` 链":
    "Splits interior non-finite or `null` samples into separate open subpaths without bridging gaps; returns `null` when no valid run has at least 2 distinct points; under `'smooth'`, collapses open monotonic collinear runs into a single `line` and fits non-collinear runs into centripetal Catmull-Rom `cubic` chains",
  '优先调用坐标帧自带的 `projectPolyline`；未提供时逐段委托 `projectCoordinateSegment`（自动跳过经校验的零长度重复顶点）并将各段首尾无缝拼接为连续子路径，`options.closed` 为 `true` 时闭合回连首点并追加 `close`':
    'Prefers the frame’s `projectPolyline`; otherwise delegates each consecutive segment to `projectCoordinateSegment` (skipping validated zero-length repeated vertices) and stitches them into continuous subpaths, connecting the last vertex back to the first and appending `close` when `options.closed` is `true`',
  '按四级优先级调度：`guides.projectGridLine === null` 直接返回 `null`；提供函数时调用并包装非 `RetikzPlotError` 异常；省略时对满足 `canProjectSegment` 的二维坐标帧固定 `context.role` 并沿唯一正交角色跨度投影（优先继承 `frame.projectSegment`，循环正交角色自动周期闭合）；不支持时抛出 `RetikzPlotError`':
    'Dispatches in 4-level precedence: returns `null` when `guides.projectGridLine === null`; invokes the callback and wraps non-`RetikzPlotError` exceptions; when omitted on a 2D frame satisfying `canProjectSegment`, holds `context.role` constant and projects along the orthogonal role span (preferring `frame.projectSegment` and auto-closing cyclic orthogonal roles); throws `RetikzPlotError` otherwise',
  当坐标系不具备网格线投影能力或自定义回调抛错时抛出:
    'Throws when the coordinate system does not support grid line projection or when the custom callback throws',
  '当前 Plot 入口作用域绑定的 Core 无槽位文本块逻辑尺寸测量器；传入字体与排版字段须与布局产出的 `AxisTextLayout` 保持一致':
    'Core slotless text-block logical size measurer bound to the Plot entry scope; font and typography inputs must stay consistent with the emitted `AxisTextLayout`',
  "采样使用的两个互异正交位置角色顺序；省略时默认为 `['x', 'y']`":
    "Order of two distinct orthogonal position roles used for sampling; defaults to `['x', 'y']` when omitted",
  当坐标帧不支持线段投影或自定义投影回调抛错时抛出:
    'Throws when the coordinate frame does not support segment projection or when a custom projection callback throws',
  '优先调用坐标帧自带的 `projectPolyline`；未提供时逐段投影相邻非重合有效顶点并将各段首尾无缝拼接为连续子路径，`options.closed` 为 `true` 时闭合回连首点并追加 `close`':
    'Prefers the frame’s `projectPolyline`; otherwise projects each consecutive pair of distinct valid vertices and stitches them into continuous subpaths, connecting the last vertex back to the first and appending `close` when `options.closed` is `true`',
  当坐标帧不支持折线投影或自定义投影回调抛错时抛出:
    'Throws when the coordinate frame does not support polyline projection or when a custom projection callback throws',
  '当坐标帧不支持单元投影、`cell` 缺少所需角色区间，或自定义投影回调抛错时抛出':
    'Throws when the coordinate frame does not support cell projection, `cell` is missing a required role interval, or a custom projection callback throws',
  // ADR-038 Coordinate thin 2-stage contract & guides
  '坐标系声明单个位置角色的领域语义策略（供基线收集、自动留白与初始范围推导消费）':
    'Per-role domain policy declared by a coordinate system (consumed by baseline collection, automatic padding, and initial range derivation)',
  '是否将闭合路径基线（如 area baseline / stack baseline）纳入该角色定义域并执行基线比例尺兼容校验':
    'Whether closed-path baselines (such as area or stack baselines) contribute to this role’s domain and trigger baseline scale compatibility checks',
  "该角色是否沿屏幕正交轴展开（`'x'` 或 `'y'`）；省略表示非笛卡尔屏幕轴（如极坐标角度或半径）":
    "Whether this role runs along a Cartesian screen axis (`'x'` or `'y'`); omit for non-Cartesian axes such as polar angle or radius",
  "该角色无显式 `range` 时逻辑输出范围的默认单调方向（省略默认为 `'increasing'`）":
    "Default monotonic direction for this role’s logical output range when no explicit `range` is set (defaults to `'increasing'`)",
  坐标系第一段几何布局产物基类型: 'Base type for stage 1 coordinate geometric layout outputs',
  当前坐标系计算出的绘图区矩形: 'Plot-area rectangle computed by the current coordinate system',
  坐标系解析结果: 'Coordinate resolution result',
  '坐标系可在此基础上扩展专属几何状态（如极坐标 `center`/`outerRadius`、一维轴 `origin`/`angle`）并通过泛型 `TLayout` 类型安全地透传给 `createFrame` 与 `guides`':
    'Coordinates may extend this base with specialized geometric state (such as polar `center`/`outerRadius` or 1D `origin`/`angle`) and forward it safely via `TLayout` to `createFrame` and `guides`',
  '各位置角色的逻辑布局输出范围（未应用比例尺 `reverse` 与外部 `roleRangeOverrides`）':
    'Logical layout output ranges by position role (before applying scale `reverse` or external `roleRangeOverrides`)',
  '坐标系第一段几何布局回调 `layout` 接收的只读上下文':
    'Read-only context passed to the stage 1 coordinate geometric `layout` callback',
  画布逻辑尺寸: 'Logical canvas dimensions',
  '用户传入的边距覆盖；坐标系按自身留白语义独立消费':
    'User-supplied margin overrides consumed according to the coordinate system’s own margin semantics',
  '合并图例、布局装饰与外层轴溢出收敛后的四边预留':
    'Combined four-sided reserve from legends, layout decorations, and outer axis-overflow convergence',
  'overlay / shared track 共享的目标 `plotArea` 覆盖':
    'Shared target `plotArea` override for overlay or shared-track layouts',
  '预建好的各角色比例尺与连续性信息（`initialRanges` 返回 `null` 的延迟角色此时省略）':
    'Provisional per-role scales and continuity metadata (omitting deferred roles whose `initialRanges` returned `null`)',
  '按当前预建比例尺预解析好的逐轴候选与可见刻度输入（无轴时为空数组，不额外触发 `ticks()`）':
    'Pre-resolved candidate and visible tick inputs per axis from provisional scales (empty when there are no axes, avoiding unnecessary `ticks()` calls)',
  'Core 无槽位文本块逻辑尺寸测量器': 'Core slotless logical text-block size measurer',
  '坐标系第二段帧构造回调 `createFrame` 接收的只读上下文':
    'Read-only context passed to the stage 2 coordinate `createFrame` callback',
  '`layout` 产出的绘图区矩形': 'Plot-area rectangle produced by `layout`',
  '应用逻辑布局范围与 `roleRangeOverrides` 后的最终不可变只读位置比例尺':
    'Final immutable read-only position scales after applying logical layout ranges and `roleRangeOverrides`',
  '应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向）':
    'Effective logical spans per role before applying `roleRangeOverrides` (including `reverse` orientation)',
  各角色位置比例尺的拓扑连续性: 'Topological continuity of each role’s position scale',
  按最终不可变比例尺刷新后的逐轴候选与可见刻度输入:
    'Per-axis candidate and visible tick inputs refreshed against the final immutable scales',
  '由图元领域收集的按角色自定义刻度（如区间边界居中刻度）':
    'Custom per-role ticks collected from marks (such as centered interval-bound ticks)',
  '静态声明在 `CoordinateDefinition.guides` 上的坐标系引导定义':
    'Static coordinate guide definition declared on `CoordinateDefinition.guides`',
  坐标系操作配置类型: 'Coordinate operation configuration type',
  '`layout` 产出的自定义布局状态类型': 'Custom layout state type produced by `layout`',
  '按当前坐标系布局状态与坐标帧计算各轴几何布局；须按 `context.axes` 原顺序返回等长数组':
    'Computes geometric layouts for each axis from the active layout state and coordinate frame; must return an array aligned one-to-one with `context.axes`',
  '将单条网格线投影为 Core `PathCommand`；设为 `null` 表示该坐标系显式不绘制网格':
    'Projects a single grid line into Core `PathCommand` curves; set to `null` to explicitly disable grid rendering',
  '`frame` 提供纯空间投影能力，`plotArea` 供布局、裁切与定位器使用，`logicalRanges` 供分面/多视图补算轴与网格复用，可选 `guides` 提供已绑定的轴布局与网格曲线投影能力':
    '`frame` provides pure spatial projection, `plotArea` feeds layout, clipping, and locators, `logicalRanges` preserves logical spans for facet/multi-view guide reuse, and optional `guides` provides bound axis layout and grid projection',
  '可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，二维满足 `canProjectSegment` 的坐标系自动启用默认正交网格投影':
    'Optional coordinate-specific spatial guide geometry capability; omitting it falls back to generic curved axes for axis layout and enables default orthogonal grid projection on 2D frames satisfying `canProjectSegment`',
  '坐标系运行时定义（薄几何声明契约）': 'Runtime coordinate definition (thin geometric declaration contract)',
  '仅声明位置角色策略、两段纯几何布局 `layout → createFrame` 与静态 `guides`；\n  数据收集、比例尺推导、不可变范围重建、刻度解析与轴溢出收敛统一由 `resolve/coordinate` 编排':
    'Declares only per-role policies, two-stage pure geometric `layout → createFrame`, and static `guides`; data collection, scale derivation, immutable range rebuilding, tick resolution, and axis-overflow convergence are orchestrated centrally by `resolve/coordinate`',
  '坐标系 schema 解析的操作类型': 'Operation type parsed by the coordinate schema',
  '`layout` 返回并透传给 `createFrame` / `guides` 的布局状态类型':
    'Layout state type returned by `layout` and forwarded to `createFrame` and `guides`',
  '各位置角色的基线归属、屏幕轴语义与默认范围方向声明（可静态声明或按操作动态计算）':
    'Per-role baseline inclusion, screen-axis semantics, and default range direction (declared statically or computed from the operation)',
  '预建阶段各角色的初始数值范围；对某角色返回 `null` 表示延迟至 `layout` 返回该角色范围后再建尺':
    'Provisional initial numeric ranges per role before `layout`; returning `null` for a role defers scale construction until `layout` returns its range',
  '第一段纯几何布局：根据预建比例尺与逐轴刻度计算 `plotArea`、角色逻辑 `ranges` 与自定义布局状态':
    'Stage 1 pure geometric layout: computes `plotArea`, logical `ranges`, and custom layout state from provisional scales and axis inputs',
  '第二段纯空间帧构造：基于最终不可变比例尺与 `layout` 状态构造 `CoordinateFrame`':
    'Stage 2 pure spatial frame builder: constructs `CoordinateFrame` from final immutable scales and `layout` state',
  '可选的静态空间引导几何定义；由 `resolve` 层绑定 `operation`/`frame`/`layout` 产出 `CoordinateGuideCapability`':
    'Optional static spatial guide geometry definition; bound by the `resolve` layer with `operation`, `frame`, and `layout` into a `CoordinateGuideCapability`',
  'registry 内部使用的宽类型（同步擦除 `TOperation` 与 `TLayout` 逆变位）':
    'Wide registry type erasing contravariant `TOperation` and `TLayout` positions',
  'registry 需要存放不同操作与布局泛型的 definition；取出后由具体 schema parse 与布局结果配对调用':
    'The registry stores definitions with heterogeneous operation and layout generics; each retrieved definition parses its operation with its schema and pairs its own `layout` result',
  泛型擦除后的角色策略声明: 'Type-erased role policy declaration',
  泛型擦除后的预建初始范围声明: 'Type-erased provisional initial range declaration',
  泛型擦除后的第一段纯几何布局钩子: 'Type-erased stage 1 pure geometric layout hook',
  泛型擦除后的第二段纯空间帧构造钩子: 'Type-erased stage 2 pure spatial frame builder hook',
  泛型擦除后的静态引导几何定义: 'Type-erased static guide geometry definition',
  '定义一个坐标系 definition（自动推导操作类型与 `layout` 几何状态类型 `TLayout`）':
    'Defines a coordinate system (inferring the operation type and `layout` geometric state type `TLayout`)',
  '`layout` 返回并透传给 `createFrame` 与 `guides` 的自定义布局状态类型':
    'Custom layout state type returned by `layout` and forwarded to `createFrame` and `guides`',
  '坐标配置 Schema、位置角色、两段纯几何布局与可选引导定义':
    'Coordinate schema, position roles, two-stage pure geometric layout, and optional guide definition',
  // ADR-038 Guide Axis & Grid extensions
  '单条坐标轴经 `resolve` 层预解析后的候选与可见刻度输入':
    'Candidate and visible tick inputs pre-resolved for a single axis by the `resolve` layer',
  当前坐标轴引导配置: 'Active axis guide configuration',
  '经显式刻度、区间居中刻度或比例尺刻度解析得到的完整候选刻度集（未经 density 抽样）':
    'Full candidate tick set resolved from explicit ticks, interval bounds, or the scale (before density sampling)',
  '按 `guide.ticks.density` 抽样后的可见刻度集': 'Visible tick set after applying `guide.ticks.density` sampling',
  '坐标轴几何布局上下文（不含溯源等下沉期字段；逐轴刻度与逻辑跨度已由 `resolve` 层预解析）':
    'Axis geometric layout context (excluding lowering-time fields; per-axis ticks and logical spans are pre-resolved by `resolve`)',
  已预解析候选与可见刻度的待布局坐标轴列表: 'Axes to lay out with pre-resolved candidate and visible ticks',
  '坐标系在应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向）':
    'Effective logical spans per role before applying `roleRangeOverrides` (including `reverse` orientation)',
  '显式给出的角色以该范围决定轴线跨度，未列角色或省略整个对象时沿用 `logicalRanges`；刻度位置仍由当前映射比例尺决定':
    'Listed roles use these ranges for axis span, while omitted roles or an omitted object fall back to `logicalRanges`; tick positions still come from the active mapping scales',
  '传给 `CoordinateGuideDefinition.projectGridLine` 的扩展网格投影上下文（附带逻辑跨度基线）':
    'Extended grid projection context passed to `CoordinateGuideDefinition.projectGridLine` (including baseline `logicalRanges`)',
  '按当前布局与坐标帧投影单根轴，省略时使用通用曲轴投影，返回 null 跳过整根轴':
    'Projects a single axis from the active layout and frame; falls back to generic curved axis projection when omitted, or returns `null` to skip the axis',
  '坐标系提供的空间引导几何能力（仅产出单轴几何与网格路径命令，不产出 Core 场景树 IR）':
    'Spatial guide geometry capability provided by a coordinate system (outputs single-axis geometry and grid path commands only, never Core scene-tree IR)',
  '投影单根坐标轴，省略时使用通用曲轴投影，返回 null 跳过整根轴':
    'Projects a single axis; falls back to generic curved axis projection when omitted, or returns `null` to skip the axis',
  '单轴投影所需的刻度输入与逻辑、视觉跨度':
    'Tick inputs plus logical and visual role spans required to project a single axis',
  '当前轴的配置、候选刻度与可见刻度': 'Active axis guide configuration, candidate ticks, and visible ticks',
  轴上采样点的屏幕位置与局部单位方向: 'Screen position and local unit frame at a sampled point along an axis',
  轴基点: 'Axis baseline point',
  '沿轴值递增方向的切向，用于标题锚点与切向偏移':
    'Unit tangent along increasing axis values, used for title anchoring and tangential shifts',
  '文字旋转使用的正立切向，省略时使用 tangent':
    'Upright tangent used for text rotation; defaults to `tangent` when omitted',
  '形状刻度使用的切向，省略时使用 tangent': 'Tangent used for shape tick marks; defaults to `tangent` when omitted',
  '指向刻度、标签与标题的外法向': 'Outward unit normal pointing toward ticks, labels, and the title',
  单个刻度标签在旋转与避让前的定位输入:
    'Placement context for a single tick label before rotation and overlap avoidance',
  刻度所在的局部坐标帧: 'Local axis point frame at the tick',
  标签未旋转时的逻辑尺寸: 'Unrotated logical dimensions of the tick label',
  刻度沿法向占用的长度: 'Tick length along the outward normal',
  刻度与标签之间的间距: 'Gap between tick end and tick label',
  单个刻度标签的初始位置与默认对齐: 'Initial position and default alignment for a single tick label',
  标签中心的屏幕坐标: 'Screen coordinates of the label center',
  未显式指定文字对齐时使用的水平对齐: 'Default horizontal text alignment when not explicitly specified',
  '刻度标签旋转、避让与边界处理策略': 'Rotation, overlap avoidance, and boundary handling policy for tick labels',
  决定自动旋转的候选角度: 'Mode selecting candidate angles for automatic rotation',
  检测标签重叠的屏幕方向: 'Screen axis used for tick label overlap detection',
  单方向边界处理使用的屏幕范围: 'Screen span used for single-axis boundary handling',
  '旋转后沿采样帧法向的对齐方式；省略时保持中心不动':
    'Alignment along the sampled frame normal after rotation; keeps the center unchanged when omitted',
  初始定位时是否按固定旋转后的包围盒计算支撑距离:
    'Whether initial label placement computes support distance from the fixed-rotation bounding box',
  '单轴投影结果，刻度、标签与标题由共享布局按采样帧生成':
    'Single-axis projection result from which the shared axis engine builds ticks, labels, and title',
  '轴基线路径，null 仅省略基线': 'Axis baseline path commands; `null` omits only the baseline',
  '按比例尺映射值采样，返回 null 跳过该刻度':
    'Samples a local frame at a mapped scale value; returns `null` to skip the tick',
  '按轴跨度比例（0 到 1）采样，返回 null 跳过标题':
    'Samples a local frame at a normalized axis ratio (0 to 1); returns `null` to skip the title',
  '开放轴的负端与正端，用于判定箭头附近的刻度':
    'Negative and positive screen endpoints of an open axis, used to hide ticks near arrows',
  '覆写单个标签的初始定位，省略时按外法向放置':
    'Overrides initial placement for a single tick label; defaults to outward normal placement when omitted',
  '标签布局策略，省略时按二维包围盒避让':
    'Tick label layout policy; defaults to 2D bounding-box avoidance when omitted',
  是否应用引导配置中的轴交点刻度与标签策略:
    'Whether to apply axis-crossing tick and label policies from the guide config',
  '标题未指定旋转或方向时使用的角度（度）':
    'Fallback title rotation in degrees when neither rotate nor orientation is specified',
  // Position Adjustment flat contract
  'Mark 暴露给位置调整管线的稳定目标（包内基类型）': 'Stable mark target exposed to the position adjustment pipeline',
  '同一 Mark operation 内唯一且确定的目标键': 'Unique deterministic target key within a single mark operation',
  目标对应的有效数据行: 'Valid data instance corresponding to this target',
  '按规范角色顺序（`x → y → z`）排列的原始角色值': 'Raw role values ordered canonically (`x → y → z`)',
  '按规范角色顺序（`x → y → z`）排列的映射值；原始角色无效时为 null':
    'Mapped values ordered canonically (`x → y → z`), or `null` when raw role values are invalid',
  '已完成 position scale 映射的位置调整目标': 'Position adjustment target after position scale mapping',
  '已完成 coordinate projection 的位置调整目标': 'Position adjustment target after coordinate projection',
  '最终屏幕位置；映射或投影无效时为 null': 'Final screen position, or `null` when mapping or projection is invalid',
  '角色空间位置调整的上下文（供 `measure` 与 `adjust` 共用，含当轮动态比例尺）':
    'Role-space position adjustment context shared by `measure` and `adjust` (including per-pass active scales)',
  映射值数组采用的位置角色顺序: 'Position role order of the mapped value arrays',
  当轮各位置角色绑定的有效只读尺度: 'Active read-only scales bound to each position role for the current pass',
  包含角色映射结果的待处理目标: 'Targets containing their mapped role values',
  当前绘图区宽度: 'Current plot-area width',
  当前绘图区高度: 'Current plot-area height',
  屏幕空间位置调整的执行上下文: 'Execution context for screen-space position adjustments',
  数据目标采用的位置角色顺序: 'Position role order of the data targets',
  包含屏幕投影位置的待调整目标: 'Targets to adjust containing their projected screen positions',
  供调整算法查询视觉尺寸等信息的通道集合:
    'Mark channels queried by adjustment algorithms for visual extents such as size',
  角色空间位置调整在各角色数值两侧可能产生的保守偏移包络:
    'Conservative offset envelope per role toward lower and upper numeric directions',
  向角色数值减小一侧的最大偏移量: 'Maximum offset toward decreasing role values',
  向角色数值增大一侧的最大偏移量: 'Maximum offset toward increasing role values',
  在角色坐标空间调整位置的能力定义: 'Definition for a position adjustment operating in role coordinate space',
  'schema 校验后传入 `measure` / `adjust` 的操作类型':
    'Operation type validated by the schema and passed to `measure` / `adjust`',
  '位置调整唯一注册键，须与 `schema` 声明的 `kind` 字面量一致':
    'Unique registration key matching the literal `kind` declared by `schema`',
  '将调整安排在尺度映射之后、坐标投影之前':
    'Schedules the adjustment after scale mapping and before coordinate projection',
  '解析调整操作的 schema，其 `kind` 字段须与定义一致':
    'Schema validating the adjustment operation, whose `kind` field must match the definition',
  '测量当轮角色坐标中调整可能产生的保守偏移包络；提供即声明参与 containment 收敛':
    'Measures conservative role-space offset bounds for the current pass; providing this opts into containment convergence',
  '按 `context.targets` 原顺序返回等长的调整后映射值数组（无效目标保留 `null`）':
    'Returns adjusted mapped value vectors aligned one-to-one with `context.targets` (`null` preserved for invalid targets)',
  在屏幕坐标空间调整位置的能力定义: 'Definition for a position adjustment operating in screen coordinate space',
  'schema 校验后传入 `adjust` 的操作类型': 'Operation type validated by the schema and passed to `adjust`',
  '将调整安排在坐标投影之后、图元生成之前':
    'Schedules the adjustment after coordinate projection and before mark emission',
  '按 `context.targets` 原顺序返回等长的调整后屏幕位置数组（无效目标保留 `null`）':
    'Returns adjusted screen positions aligned one-to-one with `context.targets` (`null` preserved for invalid targets)',
  'Runtime Adjustment Definition；不进入 Plot IR': 'Runtime Adjustment Definition; never serialized into Plot IR',
  '位移定义 schema 与回调共享的操作类型': 'Operation type shared between the adjustment schema and its callbacks',
  'Adjustment registry 内部宽类型': 'Wide internal type for the Adjustment registry',
  位置调整唯一注册键: 'Unique registration key for the position adjustment',
  决定调整发生在角色映射后还是屏幕投影后:
    'Determines whether the adjustment runs after role mapping or after screen projection',
  '解析调整操作的 schema': 'Schema validating the adjustment operation',
  测量当轮角色坐标中调整可能产生的保守偏移包络: 'Measures conservative role-space offset bounds for the current pass',
  计算角色空间调整后的映射值数组: 'Computes adjusted mapped role value vectors in role space',
  计算屏幕空间调整后的位置数组: 'Computes adjusted screen positions in screen space',
  定义角色空间的位置调整能力: 'Defines a role-space position adjustment capability',
  位置调整的唯一注册名称: 'Unique registration key of the position adjustment',
  '该空间的 schema 与回调共同消费的操作类型': 'Operation type consumed by both the schema and callbacks in this space',
  角色空间位置调整定义: 'Role-space position adjustment definition',
  原样返回传入的角色空间位置调整定义: 'Returns the supplied role-space position adjustment definition unchanged',
  定义屏幕空间的位置调整能力: 'Defines a screen-space position adjustment capability',
  屏幕空间位置调整定义: 'Screen-space position adjustment definition',
  原样返回传入的屏幕空间位置调整定义: 'Returns the supplied screen-space position adjustment definition unchanged',
  定义角色空间或屏幕空间的位置调整能力: 'Defines a role-space or screen-space position adjustment capability',
  '合并内置与自定义位置调整定义并建立按 `kind` 索引的注册表':
    'Merges built-in and custom position adjustment definitions into a registry indexed by `kind`',
  '自定义位置调整定义列表；省略时仅包含内置定义':
    'Custom position adjustment definitions; omit to register only built-ins',
  '按位置调整 `kind` 索引的完整注册表': 'Complete registry indexed by position adjustment `kind`',
  '当自定义定义与内置或已有定义重复注册同一 `kind` 时抛出':
    'Throws when a custom definition duplicates a built-in or previously registered `kind`',
  "沿屏幕正交轴展开的角色到屏幕轴向（`'x'` 或 `'y'`）的映射；省略表示非笛卡尔屏幕轴，留白按各向同性半径估算":
    "Maps roles aligned with orthogonal screen axes to `'x'` or `'y'`; omit for non-Cartesian roles so domain padding uses isotropic radii",
  "坐标系位置角色规范前缀元组：1D 为 `['x']`，2D 为 `['x', 'y']`，3D 为 `['x', 'y', 'z']`":
    "Canonical prefix tuple of coordinate position roles: `['x']` for 1D, `['x', 'y']` for 2D, and `['x', 'y', 'z']` for 3D",
  '单个位置角色在坐标帧上的比例尺、拓扑与局部几何能力':
    'Scale, topology, and local geometry capabilities of a single position role on a coordinate frame',
  '该角色的位置比例尺（可选），供引导组件、区间图元与位置调整使用':
    'Optional position scale for this role, consumed by guides, interval marks, and position adjustments',
  '该角色是否首尾循环闭合（如 360° 闭合极角）；循环角色不产生首尾边界接缝，网格与分轨按周期处理':
    'Whether this role wraps cyclically (such as a 360° closed polar angle); cyclic roles have no boundary seam and are treated periodically by grids and tracks',
  '固定其他角色时，该角色映射参数递增方向的屏幕切向量（有限非零向量，奇点或尖点返回 `null`）':
    'Screen tangent vector as this role’s mapped parameter increases while other roles stay fixed (finite nonzero vector, or `null` at singularities or cusps)',
  '该角色等值边界正向的屏幕单位法向量（用于留白与位置调整边界约束）':
    'Screen unit normal pointing along the positive direction of constant-role boundaries (used for domain padding and placement containment)',
  '将屏幕图元外缘尺寸换算为该角色比例尺输出单位；无法保证约束时返回 `null`':
    'Converts a screen glyph outer extent into this role’s scale output units; returns `null` when containment cannot be guaranteed',
  '运行时坐标帧按规范前缀 `x` / `x, y` / `x, y, z` 聚合的位置角色能力表':
    'Per-role capability table aggregated by canonical prefix (`x`, `x/y`, or `x/y/z`) on a runtime coordinate frame',
  '映射角色空间中的单段线段（起止端点向量长度须与 `frame.roles` 维度一致），供 `projectSegment` 投影为 Core `PathCommand` 曲线':
    'Single segment in mapped role space (endpoint vector lengths must match the dimensionality of `frame.roles`), projected into Core `PathCommand` curves by `projectSegment`',
  '起点映射角色向量（长度须与 `frame.roles` 维度一致）':
    'Start mapped role vector (length must match the dimensionality of `frame.roles`)',
  '终点映射角色向量（长度须与 `frame.roles` 维度一致）':
    'End mapped role vector (length must match the dimensionality of `frame.roles`)',
  '按规范前缀 `x` / `x, y` / `x, y, z` 聚合的位置角色能力表':
    'Per-role capability table aggregated by canonical prefix (`x`, `x/y`, or `x/y/z`)',
  '键集合决定坐标系维度以及传入 `mapRoles` / `projectPoint` 的规范顺序（恒为 `x → y → z`）；每个角色按需声明 `scale`、`cyclic`、`tangentAt`、`boundaryNormalAt` 与 `screenExtentToRoleUnits`':
    'The key set determines coordinate dimensionality and the canonical slot order passed to `mapRoles` / `projectPoint` (always `x → y → z`); each role declares optional `scale`, `cyclic`, `tangentAt`, `boundaryNormalAt`, and `screenExtentToRoleUnits`',
  "该坐标系消费的规范前缀位置角色元组（`['x']`、`['x', 'y']` 或 `['x', 'y', 'z']`），用于 required-channel 与 guide-dimension 校验":
    "Canonical prefix tuple of position roles consumed by this coordinate (`['x']`, `['x', 'y']`, or `['x', 'y', 'z']`), used for required-channel and guide-dimension validation",
  '保留注册的真实 `type`，按规范前缀 `x` / `x, y` / `x, y, z` 聚合单角色能力表，并挂载必填的 `mapRoles` / `projectPoint` 两段投影及四个统一三态几何槽位（`plotAreaGeometry`、`projectCell`、`projectSegment`、`projectPolyline`：省略启用默认兜底、传值覆写、`null` 显式禁用）':
    'Preserves the registered `type`, aggregates per-role capabilities under canonical prefix `x` / `x, y` / `x, y, z`, and attaches required `mapRoles` / `projectPoint` projections plus four uniform tri-state geometry slots (`plotAreaGeometry`, `projectCell`, `projectSegment`, `projectPolyline`: omit for default fallback, pass a value/callback to override, or set `null` to disable)',
  '位置角色重复、非规范 `[x, y, z]` 前缀、`maxAxisReservePasses` 非正整数或注册类型冲突':
    'Duplicate position roles, non-canonical `[x, y, z]` prefix, non-positive-integer `maxAxisReservePasses`, or conflicting coordinate registration types',
  '按规范前缀聚合的位置角色能力表，键集合决定维度及 `mapRoles` / `projectPoint` 的向量槽位顺序（恒为 `x → y → z`）':
    'Per-role capability table aggregated by canonical prefix; its keys determine dimensionality and the vector slot order passed to `mapRoles` / `projectPoint` (always `x → y → z`)',
  '当前坐标系绘图区背景与边框的 Core 节点几何描述（三态）':
    'Core node geometry describing the plot-area background and border (tri-state)',
  '省略时默认支持绘图区并回退为 `plotArea` 轴对齐矩形；提供几何时覆写绘图区形状；设为 `null` 表示该坐标系无二维绘图区（关闭绘图区背景、边框、区域锚点与 `PathMark`）':
    'Omit to support a plot area defaulting to the axis-aligned `plotArea` rectangle; pass geometry to override the shape; set `null` to indicate no 2D plot area (disabling plot-area background, border, region anchors, and `PathMark`)',
  '正交单元投影为 Core 节点几何的闭式或自定义覆写（三态）':
    'Closed-form or custom override projecting an orthogonal cell to Core node geometry (tri-state)',
  '省略时对二维坐标帧自动启用多点采样多边形兜底；提供函数时覆写默认采样（退化单元返回 `null`）；设为 `null` 时显式禁用单元投影':
    'Omit to enable multi-point sampled contour fallback on 2D frames; pass a function to override default sampling (returning `null` for degenerate cells); set `null` to disable cell projection explicitly',
  '有序映射角色顶点序列投影为 Core `PathCommand` 曲线的闭式或自定义覆写（三态）':
    'Closed-form or custom override projecting an ordered sequence of mapped role vertices into Core `PathCommand` curves (tri-state)',
  '省略时沿用 `projectSegment` 或默认采样逐段无缝拼接；提供函数时覆写整条折线投影（退化时返回 `null`）；设为 `null` 时显式禁用折线投影':
    'Omit to stitch segments seamlessly via `projectSegment` or default sampling; pass a function to override full polyline projection (returning `null` when degenerate); set `null` to disable polyline projection explicitly',
  '映射角色空间线段投影为 Core `PathCommand` 曲线的闭式或自定义覆写（三态）':
    'Closed-form or custom override projecting a mapped role-space segment into Core `PathCommand` curves (tri-state)',
  '省略时对任意维度自动启用参数采样与曲线拟合兜底（含二维默认正交网格）；提供函数时覆写默认拟合（不可投影时返回 `null`）；设为 `null` 时显式禁用线段投影':
    'Omit to enable parametric sampling and curve fitting in any dimension (including 2D default orthogonal grids); pass a function to override default fitting (returning `null` when unprojectable); set `null` to disable segment projection explicitly',
  '坐标帧核心投影函数与可选三态几何槽位配置，详见 `CoordinateFrameOptions`':
    'Core projection callbacks and optional tri-state geometry slots for the frame; see `CoordinateFrameOptions`',
  '坐标帧将 `projectCell` 设为 `null` 时返回 `false`；提供函数时返回 `true`；省略时对二维坐标帧自动启用默认多点采样多边形兜底':
    'Returns `false` when `projectCell` is `null`; returns `true` when a function is provided; when omitted, enables default multi-point sampled contour fallback on 2D frames',
  '坐标帧将 `projectPolyline` 设为 `null` 时返回 `false`；提供函数或满足 `canProjectSegment` 时返回 `true`':
    'Returns `false` when `projectPolyline` is `null`; returns `true` when a function is provided or `canProjectSegment` holds',
  '坐标帧将 `projectSegment` 设为 `null` 时返回 `false`；提供函数或省略时返回 `true`（省略时启用默认参数采样与曲线拟合兜底）':
    'Returns `false` when `projectSegment` is `null`; returns `true` when provided as a function or omitted (enabling default parametric sampling and curve fitting)',
  '单个位置角色经比例尺映射后的值域数值（非原始数据值，也不必然等于屏幕像素，例如极坐标角向为角度）':
    'Range-space numeric value of a single position role after scale mapping (neither a raw domain datum nor necessarily screen pixels, e.g. degrees for polar angle)',
  '将数据值映射为角色值域数值（连续比例尺直接映射，band 取带宽中心，point 取点位）；非法值返回 `NaN`':
    'Maps a data value to a role range-space numeric value (direct for continuous, band center for band, point position for point); returns `NaN` for invalid values',
  网格线在该角色比例尺映射空间中的值: 'Mapped role-space value of the grid line along this role',
  '单条网格线的角色、角色映射值与可选跨度覆盖':
    'Role, mapped role-space value, and optional span overrides for a single grid line',
  '坐标系对图元 `properties.projectionOptions` 与伴生单元投影通道的声明契约':
    'Declaration contract for mark `properties.projectionOptions` validation and companion cell-projection channels',
  '该坐标系接受的图元 `properties.projectionOptions` 校验与伴生单元投影通道映射声明（内置与自定义共用同一契约）':
    'Validation schemas for mark `properties.projectionOptions` and companion cell-projection channel mappings accepted by this coordinate (shared by built-in and custom definitions)',
  '默认沿坐标几何投影；`screen` 直接连接投影后的角点':
    'Projects along coordinate geometry by default; `screen` connects projected corners directly',
  '线段与轨迹投影覆写选项：内置坐标系线段投影选项或自定义坐标系开放 JSON 对象':
    'Segment and polyline projection override options: built-in coordinate segment options or an open JSON object for custom coordinates',
  '`projectCell` 参数键到伴生单元投影通道定义的映射表（自动注册并限定仅本坐标系与区间类图元可用）':
    'Map from `projectCell` parameter keys to companion cell-projection channel definitions (auto-registered and scoped to this coordinate and interval-like marks)',
  '按规范角色名（`x` / `y` / `z`）读取已精确解析的 coordinate operation 的位置 scale 名称':
    'Reads positional scale names from an already parsed coordinate operation by canonical role (`x` / `y` / `z`)',
  包含位置角色声明的坐标定义: 'Coordinate definition declaring its position roles',
  '按规范角色名（`x` / `y` / `z`）把位置 scale 名称写回 coordinate operation':
    'Writes positional scale names back into a coordinate operation by canonical role (`x` / `y` / `z`)',
  '消费原始 Source operation，保留其它配置并写入适用角色的比例尺名称，不重复解析':
    'Consumes the raw Source operation, preserves unrelated config, and writes applicable role scale names without re-parsing',
  '位置角色重复、非规范 `[x, y, z]` 前缀或注册类型冲突':
    'Duplicate position roles, non-canonical `[x, y, z]` prefix, or conflicting coordinate registration types',
  合并图例与布局装饰后的四边预留: 'Combined four-side reserve for legends and layout decorations',
  '预建好的各角色只读位置比例尺（`initialRanges` 返回 `null` 的延迟角色此时省略）':
    'Provisional read-only position scales by role (deferred roles where `initialRanges` returns `null` are omitted)',
  '仅声明位置角色策略、两段纯几何布局 `layout → createFrame` 与静态 `guides`；\n数据收集、比例尺推导、不可变范围重建与刻度解析统一由 `resolve/coordinate` 编排':
    'Declares only position-role policy, two-stage pure geometric layout (`layout → createFrame`), and static `guides`; data collection, scale derivation, immutable range rebuilding, and tick resolution are orchestrated uniformly by `resolve/coordinate`',
  位置比例尺的几何与刻度描述符: 'Geometry and tick descriptor for a position scale',
  '单轴投影结果（三态拓扑互斥联合），刻度、标签与标题由共享布局按采样帧生成':
    'Single-axis projection result (3-way mutually exclusive topology union); ticks, labels, and titles are assembled from sampled frames',
  '轴基线路径，`null` 仅省略基线': 'Axis baseline path; `null` omits only the baseline',
  '无副作用幂等放置回调；在初始定位、候选角试算、重测与错行时均可重复调用，省略时按近轴端点公式放置':
    'Pure, repeatable placement callback invoked during initial placement, candidate rotation, re-measurement, and staggering; omits to use near-axis endpoint alignment',
  '按比例尺映射值采样，返回 `null` 跳过该刻度':
    'Samples a frame by mapped scale value; returns `null` to skip that tick',
  '按轴跨度比例（`0` 到 `1`）采样，返回 `null` 跳过标题':
    'Samples a frame by normalized axis span ratio (`0` to `1`); returns `null` to skip the title',
  '闭合轴（如完整极坐标角轴与周期性闭环自定义轴）；不可带端点，不执行直线 `bounds`':
    'Closed loop axis (e.g. full polar angular axis or periodic custom loop); forbids endpoints and skips straight-axis `bounds`',
  '开放直线轴；必须提供负端与正端，支持切向 `bounds` 与水平轴默认旋转':
    'Open straight axis; requires negative and positive endpoints and enables tangent `bounds` plus default rotation on near-horizontal axes',
  '开放曲线轴；可选端点仅用于箭头附近刻度避让，不触发直线 `bounds` 与默认旋转':
    'Open curved axis; optional endpoints are used only for arrow-endpoint tick hiding and do not enable straight-axis `bounds` or default rotation',
  '可选样式覆写（不含 `textAlign`，对齐统一由顶层 `textAlign` 表达；`textOverflow: null` 用于清除 Plot 层默认溢出策略）；省略时由下沉阶段从对应 `IRPlotAxisGuide` 部件继承':
    'Optional style override (excluding `textAlign`, which lives on the top-level field; `textOverflow: null` strips Plot-level default overflow); omits to inherit from the corresponding `IRPlotAxisGuide` slot during lowering',
  "文本块内水平对齐方式（复用 Core `NodeTextAlign` 值原子）；省略按 `'middle'` 处理":
    "Horizontal alignment within the text block (reusing Core `NodeTextAlign`); omits to default to `'middle'`",
  单个刻度标签的位置与默认对齐: 'Position and default alignment for a single tick label',
  '单个刻度标签在初始定位、候选旋转、重测与错行阶段的纯定位输入':
    'Pure placement context for a single tick label during initial placement, candidate rotation, re-measurement, and staggering',
  '本次放置/试算使用的顺时针旋转角（度），未旋转时为 `0`':
    'Clockwise rotation angle in degrees for this placement or candidate pass (`0` when unrotated)',
  '本次放置/试算使用的未旋转文本块逻辑尺寸（`ellipsis` / `wrap` 重测后更新）':
    'Unrotated logical text-block metrics for this placement or candidate pass (updated after `ellipsis` / `wrap` re-measurement)',
  '刻度末端到标签的法向间距（错行阶段包含当前层的额外法向偏移）':
    'Normal gap from tick end to label (includes the extra lane offset during staggering)',
  '声明了显式连续 `scale.range` 的固定范围角色列表；省略表示无固定范围角色，首段试算不重映射这些角色':
    'Roles with an explicit continuous `scale.range`; omits when no roles are locked so pre-layout passes do not remap locked roles',
  '当前有效 Guide 跨度范围覆盖；省略表示无覆盖，供首段试算对齐轴线投影跨度与闭合拓扑':
    'Active guide visual span overrides; omits when absent so pre-layout passes align projected axis spans and closed-loop topology',
  '单条坐标轴经 `resolve` 层预解析后的候选与可见刻度描述符':
    'Pre-resolved descriptor of candidate and visible ticks for a single axis produced by the `resolve` layer',
  按最终不可变比例尺刷新后的逐轴候选与可见刻度描述符:
    'Per-axis candidate and visible tick descriptors refreshed against the final immutable scales',
  '按当前预建比例尺预解析好的逐轴候选与可见刻度描述符（无轴时为空数组，不额外触发 `ticks()`）':
    'Per-axis candidate and visible tick descriptors pre-resolved from provisional scales (empty array when there are no axes, without calling `ticks()`)',
};
const normalizedTranslations = new Map<string, string>();
for (const [key, value] of Object.entries(translations)) {
  if (value !== undefined) normalizedTranslations.set(key.replace(/\r?\n[ \t]+/g, '\n'), value);
}
const missing = new Set<string>();
/** 只翻译说明，代码标识符保持原样 */
export const translatePlotSpatial = (source: string): string => {
  const text = source.trim();
  const matched = translations[text] ?? normalizedTranslations.get(text.replace(/\r?\n[ \t]+/g, '\n'));
  if (matched !== undefined) return matched;
  if (/\p{Script=Han}/u.test(text)) missing.add(text);
  return text;
};
/** 缺译时阻止写入英文产物 */
export const assertPlotSpatialTranslated = (): void => {
  if (missing.size) throw new Error(`Missing spatial translations: ${JSON.stringify([...missing], null, 2)}`);
};
