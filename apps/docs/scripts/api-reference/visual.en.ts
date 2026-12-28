const translations: Partial<Record<string, string>> = {
  '图案中可覆盖的单条线型，描边可引用嵌套 paint': 'Pattern line overrides; the stroke may reference a nested paint',
  '图案实例；显式递归边界使嵌套 paint 的输入与输出类型一致': 'Pattern instance with recursively typed motif paints',
  '混合模式：解析后值；undefined / normal = 普通 source-over':
    'Resolved blend mode; omitted or normal uses source-over',
  '填充：纯色 / 资源表 paint server（gradient）/ contextStroke；不填表示不填充':
    'Fill paint: a color, registered resource, or context stroke',
  '填充透明度 0~1': 'Fill opacity from 0 to 1',
  '填充规则：`nonzero`（默认）/ `evenodd`（环形 / 孔洞场景）': 'Fill rule: nonzero (default) or evenodd for holes',
  '整体透明度 0~1': 'Overall opacity from 0 to 1',
  '圆点半径，不参与线型覆盖': 'Dot radius, independent of line style overrides',
  '投影：解析后对象（preset 已展开 + 显式覆盖合并）；undefined = 无投影':
    'Resolved shadow with preset and explicit overrides merged; omitted means no shadow',
  '描边：纯色 / 资源表 paint server（gradient）/ contextStroke':
    'Stroke paint: a color, registered resource, or context stroke',
  '描边透明度 0~1': 'Stroke opacity from 0 to 1',
  'motif 描边宽，与圆点半径独立': 'Motif stroke width, independent of the dot radius',
  '内置图案：平行线、圆点和网格': 'Built-in patterns: parallel lines, dots, and grids',
  缓动能力注册表: 'easing registry',
  'Pattern 单条线 motif 的可序列化样式覆盖': 'Serializable style overrides for a pattern line motif',
  'Pattern 相邻线条的稀疏周期样式': 'Sparse repeating styles for adjacent pattern lines',
  'Pattern paint 的可序列化实例参数': 'Serializable pattern paint parameters',
  '可注册的 pattern 定义': 'A registrable pattern definition',
  '描述默认基础尺寸和 motif 几何生成能力；定义本身不进入 IR':
    'Defines the default base size and motif geometry generator; the definition itself does not enter IR',
  '`pattern.size` 省略时的基础尺寸（user units），必须为有限正数；最终 tile 周期可由 emit 结果改写':
    'Finite positive base size in user units when `pattern.size` is omitted; the emit result may change the final tile period',
  '局部 tile 坐标中的 motif 几何': 'Motif geometry in local tile coordinates',
  'pattern 名称，由 IR pattern paint 的 `shape` 引用': 'Pattern name referenced by the IR pattern paint `shape`',
  透明背景: 'Transparent background',
  'motif 自定义默认值': 'Default chosen by the motif',
  'pattern emit 的运行时上下文': 'Runtime context for pattern emission',
  '提供基础尺寸、基础样式、可选方向/周期样式和取整函数，供定义生成 motif 几何':
    'Provides base size, base style, optional directional/cyclic styles, and rounding for motif generation',
  'tile 背景填充（CSS 串）；缺省透明（字段缺省）': 'Tile background fill as a CSS string; omitted means transparent',
  'motif 主色（CSS 串，缺省 `currentColor`）': 'Motif primary color as a CSS string; defaults to `currentColor`',
  '描边 dash offset': 'Stroke dash offset',
  '解析后的描边 dash pattern；已应用显式值与 dashed / dotted 预设优先级':
    'Resolved stroke dash pattern after applying explicit values and dashed/dotted preset precedence',
  '已继承基础字段并解析 preset 的横向线条样式': 'Horizontal line style with inherited base fields and resolved presets',
  描边端点线帽: 'Stroke endpoint cap',
  描边拐角连接: 'Stroke corner join',
  '已按 index 展开并解析继承关系的线条样式周期': 'Line-style cycle expanded by index with inheritance resolved',
  '线 / 网格描边宽；dots motif 用作半径': 'Line/grid stroke width; used as radius by dots',
  '仅当用户在 `pattern.strokeWidth` 显式给值时存在；缺省时由 motif 自行决定默认值':
    'Present only when `pattern.strokeWidth` is explicit; otherwise the motif chooses its own default',
  '精度取整函数（与 compile/render 同一 round，保几何一致）':
    'Precision rounding function shared with compile/render for consistent geometry',
  '解析后的基础尺寸或间距（user units）；最终 tile 周期可由 PatternEmitResult.tileSize 覆盖':
    'Resolved base size or spacing in user units; PatternEmitResult.tileSize may override the final period',
  '已继承基础字段并解析 preset 的纵向线条样式': 'Vertical line style with inherited base fields and resolved presets',
  'Pattern definition 可返回默认周期的 motif iterable，或显式 tile 周期结果':
    'A pattern definition returns a motif iterable with the default period or an explicit tile-period result',
  'Pattern definition 的扩展 tile 输出': 'Extended tile output from a pattern definition',
  '用于 motif 周期不同于 `context.size` 的图案；编译器校验并写入最终 Scene tile':
    'For patterns whose period differs from `context.size`; the compiler validates and writes the final Scene tile',
  '最终 tile 周期（user units），必须为 finite 正数': 'Final tile period in user units; must be finite and positive',
  '内置 pattern motif 名常量（用 const + ValueOf 派生，不用 TS enum）':
    'Built-in pattern motif names, using a const object and ValueOf rather than a TypeScript enum',
  '内置 3 motif：`lines`（横向阴影线）/ `dots`（波点）/ `grid`（横竖网格）。\n  各 motif 的 tile 几何由 `BUILTIN_PATTERNS` 的 `PatternDefinition.emit` 在 compile 期产出':
    'Three built-in motifs: `lines` (horizontal hatching), `dots`, and `grid`. Their tile geometry is emitted at compile time by PatternDefinition.emit in BUILTIN_PATTERNS.',
  '校验默认尺寸并返回 pattern motif 注册项': 'Validate the default size and return a pattern motif registration',
  'RetikzCoreError 显式 defaultSize 不是有限正数时抛出':
    'RetikzCoreError if an explicit defaultSize is not a finite positive number',
  '当前是 typed identity；保留入口用于对齐 registry API，并为未来校验或归一化预留空间':
    'Currently a typed identity function; provides a consistent registry API entry and a location for future validation or normalization',
  'IR shadow 对象分支（可带 preset 与显式字段覆盖）':
    'IR shadow object with an optional preset and explicit field overrides',
  'IR shadow 对象分支（主题档位覆写或显式双轴偏移投影）':
    'IR shadow object (theme preset override or explicit two-axis offset shadow)',
  "IR shadow 完整取值（`'none'`、`$shadow.*` 或 `IRDropShadow`）":
    "Complete IR shadow value (`'none'`, `$shadow.*`, or `IRDropShadow`)",
  '显式双轴偏移投影 IR 类型（也用于主题 `tokens.shadow` 定义）':
    'Explicit two-axis offset shadow IR type (also used in theme `tokens.shadow` definitions)',
  '投影档位 Token 引用': 'Theme shadow tier token reference (`$shadow.sm`..`$shadow.2xl`)',
  投影档位引用: 'Theme shadow tier token reference (`$shadow.sm`..`$shadow.2xl`)',
  '投影档位 Token 引用（`$shadow.sm`–`$shadow.2xl`）': 'Theme shadow tier token reference (`$shadow.sm`–`$shadow.2xl`)',
  混合模式值联合: 'Union of blend-mode values',
  'W3C 分离式混合模式集（16 个）': 'The set of 16 W3C blend modes',
  '三端共有交集（SVG `mix-blend-mode` / Canvas `globalCompositeOperation`）；混合数学按 W3C 规范两端逐式相同。\n  `normal` 保留为显式值（= 省略，便于显式覆盖）':
    'Shared SVG mix-blend-mode and Canvas globalCompositeOperation modes using W3C compositing mathematics. `normal` is an explicit value equivalent to omission for overriding.',
  'preset 公共可调项（各 preset 在此之上加专有项；默认值由各 preset 给）':
    'Shared preset options; each preset adds specific options and supplies its own defaults',
  '首次迭代前延迟（毫秒）': 'Delay before the first iteration, in milliseconds',
  '单次迭代时长（毫秒）；缺省由各 preset 给':
    'Duration of one iteration in milliseconds; each preset supplies its default',
  '缓动：具名预设 / cubic-bezier 四元组 / 注册名；缺省由各 preset 给':
    'Named easing, cubic-bezier tuple, or registered name; each preset supplies its default',
  '播放触发器；缺省 load': 'Playback trigger; defaults to load',
  '`blink` 选项：谷值不透明度 + 闪烁次数（缺省无限）':
    'Blink options: minimum opacity and iteration count, defaulting to infinite',
  '闪烁谷值不透明度；缺省 0': 'Minimum opacity during flashing; defaults to 0',
  "闪烁次数；缺省 'infinite'": 'Flash iteration count; defaults to infinite',
  '`cameraTo` 选项：起止取景 `[x,y,w,h]`（均必填，纯工厂无法取当前 layout）':
    'CameraTo options: required start and end view boxes [x,y,w,h]; the pure factory cannot read the current layout',
  '起始取景 `[x, y, w, h]`（必填）': 'Required initial view box [x, y, w, h]',
  '终止取景 `[x, y, w, h]`（必填）': 'Required final view box [x, y, w, h]',
  '`colorShift` 选项：通道 + 起止色（均必填，纯工厂无法取 base 色）':
    'ColorShift options: channel and required start/end colors; the pure factory cannot read the base color',
  "变色通道；缺省 'fill'": 'Color channel; defaults to fill',
  '起始颜色（必填）': 'Required initial color',
  '终止颜色（必填）': 'Required final color',
  '`flash` 选项：谷值不透明度 + 闪烁次数': 'Flash options: minimum opacity and flash count',
  '闪烁次数；缺省 2': 'Flash count; defaults to 2',
  '`growUp` 选项：支点 `origin`（缺省底边中点，柱状图从基线长出）':
    'GrowUp options: origin, defaulting to bottom center for bars growing from a baseline',
  "缩放支点；缺省 'bottom'（底边中点）": 'Scale origin; defaults to bottom center',
  '时间轴动画 track（renderer 无关、JSON 可序列化、无函数；keyframe 给绝对展示值、末帧 = 元素 base 终态）':
    'Renderer-independent, JSON-serializable animation track without functions; keyframes contain absolute display values and the final frame represents the base settled state',
  单个动画关键帧: 'One animation keyframe',
  '`loop` 选项：循环次数 + 方向': 'Loop options: iteration count and direction',
  "每次迭代方向（如 'alternate'）": 'Direction of each iteration, such as alternate',
  "循环次数；缺省 'infinite'": 'Iteration count; defaults to infinite',
  '`pulse` 选项：峰值缩放 + 支点': 'Pulse options: peak scale and origin',
  '缩放支点（缺省几何中心）': 'Scale origin; defaults to the geometry center',
  '峰值缩放；缺省 1.1': 'Peak scale; defaults to 1.1',
  '`scaleIn` 选项：起始均匀缩放 `from` + 支点 `origin`': 'ScaleIn options: initial uniform scale from and origin',
  '起始缩放（末帧恒为 1 = base）；缺省 0.8': 'Initial scale; the final value is always 1 (base); defaults to 0.8',
  '`slideIn` 选项：轴向 + 起始位移': 'SlideIn options: axis and initial offset',
  "滑入轴向；缺省 'x'": 'Slide axis; defaults to x',
  '起始位移（末帧恒为 0 = base）；缺省 −20': 'Initial offset; the final value is always 0 (base); defaults to -20',
  '`spin` 选项：旋转支点': 'Spin options: rotation origin',
  '旋转支点（缺省几何中心）': 'Rotation origin; defaults to the geometry center',
  '`wiggle` 选项：抖动幅度（度）+ 支点 + 抖动次数':
    'Wiggle options: angular amplitude in degrees, origin, and iteration count',
  '抖动幅度（度）；缺省 5': 'Angular amplitude in degrees; defaults to 5',
  '抖动次数；缺省 3': 'Wiggle count; defaults to 3',
  '每次迭代的播放方向（抄 WAAPI / CSS animation-direction）':
    'Playback direction per iteration, following WAAPI/CSS animation-direction',
  '缓动具名预设（与 CSS 同名）；track / keyframe 亦可改用 cubic-bezier 四元组':
    'Named easing presets matching CSS; tracks and keyframes can instead use a cubic-bezier tuple',
  '活动区间外取值（抄 WAAPI / CSS animation-fill-mode）':
    'Values outside the active interval, following WAAPI/CSS animation-fill-mode',
  "可动画属性通道（renderer 无关；DrawWay 风格 const + 派生类型，裸字面量 'opacity' 仍第一形态）":
    'Renderer-independent animation channels represented by const names and derived types; literals such as opacity remain supported',
  '`viewBox` 仅在 scene 根合法（镜头），元素级 viewBox track 由 compile / render 拒；\n  `pathDraw` 是 0..1 路径画出进度；`scaleX` / `scaleY` 是非均匀缩放（柱状图从基线长出等），`scale` 是均匀缩放；\n  transform 通道（scale / scaleX / scaleY / rotate）的支点见 track 级 `origin`，缺省几何中心。\n  各后端按通道翻译：SVG WAAPI/CSS、Canvas rAF 几何 lerp':
    'viewBox is valid only at the scene root for camera animation; element-level viewBox tracks are rejected. pathDraw is stroke-reveal progress from 0 to 1. scaleX/scaleY are nonuniform scale; scale is uniform. Transform origins are specified by track.origin and default to the geometry center. SVG maps channels to WAAPI/CSS; Canvas uses animation-frame interpolation.',
  '播放触发器关键字（runtime 落地；DrawWay 风格 const + 派生类型，与其它 Animation 枚举单一真源一致）':
    'Playback trigger names implemented by the runtime, using the same const-and-derived-type convention as other animation enums',
  '持续闪烁：`opacity` 1→dim→1 无限循环（blink = 无限版 flash）':
    'Continuous flashing: opacity 1 to dim to 1 in an infinite loop; blink is the infinite form of flash',
  '镜头：scene 根 `viewBox` from→to（挂 `<Layout animations>` / IR 根 `animations`）':
    'Camera animation: scene-root viewBox from start to end, attached to Layout animations or IR root animations',
  '变色：`fill|stroke` from→to（oklch 插值，由 renderer 端处理）':
    'Color transition: fill or stroke from start to end, interpolated in OKLCH by the renderer',
  '描边画出：`pathDraw` 0→1（仅对有描边元素有效）': 'Stroke reveal: pathDraw from 0 to 1; requires a stroked element',
  '淡入：`opacity` 0→1（末帧 = base，降级见完整图）':
    'Fade in: opacity from 0 to 1; final frame matches the base value',
  '闪一下强调：`opacity` 1→dim→1，默认闪 2 次（末帧 = base = 完整可见）':
    'Flash emphasis: opacity 1 to dim to 1, twice by default; ends at base full visibility',
  '从无到有放大：`scaleIn` 的 `from: 0` 别名': 'Grow from zero: scaleIn with from set to 0',
  '从基线长出：`scaleY` 0→1，支点底边（柱状图入场）':
    'Grow from the baseline: scaleY from 0 to 1 around the bottom edge',
  '循环包装：给任意 track 叠加无限（或指定次数）循环 + 方向':
    'Loop wrapper: applies infinite or specified repetition and direction to any track',
  '脉冲：`scale` 1→peak→1 无限循环（强调 / 心跳）': 'Pulse: scale from 1 to peak and back to 1 in an infinite loop',
  '缩放入场：`scale` from→1（均匀，绕 origin）':
    'Scale entrance: uniform scale from the initial value to 1 around origin',
  '滑入：`translateX|Y` offset→0': 'Slide in: translateX or translateY from offset to zero',
  '旋转：`rotate` 0→360 无限循环、匀速（loader）': 'Spin: rotate from 0 to 360 in an infinite, constant-speed loop',
  '错峰：给一组 track 依次叠加 delay（`startMs + i*stepMs`），实现「N 元素依次入场」':
    'Stagger: assigns startMs + i * stepMs delays to tracks for sequential element entrances',
  '覆盖各 track 原有 delay（错峰编排以本 helper 为准）':
    'Overrides existing track delays; this helper owns the staggered timing',
  '抖动强调：`rotate` 0→+a→−a→+a→0 来回摆（末帧 = base 不旋转）':
    'Wiggle emphasis: rotate through 0, positive amplitude, negative amplitude, positive amplitude, and 0; ends at base rotation',
  '播放控制句柄（manual trigger / runtime 暴露给调用方）':
    'Playback handle exposed for manual triggers and runtime control',
  '停止并释放（rAF / observer / listener）': 'Stop and release animation frames, observers, and listeners',
  '暂停（保留当前时刻）': 'Pause while retaining the current time',
  '开始 / 继续播放': 'Start or resume playback',
  是否在播放: 'Whether playback is active',
  '跳到指定时刻（毫秒）并渲染该帧': 'Seek to a time in milliseconds and render that frame',
  '当前时刻（毫秒）': 'Current time in milliseconds',
  可注册的填充图案定义: 'Registrable fill pattern definition',
  '描述默认单元尺寸与局部重复图元生成逻辑；定义本身不进入 IR':
    'Describes the default tile size and local repeating motif emission logic; the definition itself is not stored in IR',
  '图案名称，由 IR 图案填充的 `shape` 字段引用': 'Pattern name referenced by the IR pattern fill `shape` field',
  '`pattern.size` 省略时的默认尺寸（绘图坐标单位），必须为有限正数；最终周期可由 `emit` 结果改写':
    'Default size in drawing units when `pattern.size` is omitted; must be a finite positive number and may be overridden by `emit`',
  生成局部单元坐标系内的重复图元: 'Emits repeating primitives in local tile coordinates',
  填充图案生成图元时的运行时上下文: 'Runtime context passed when emitting pattern primitives',
  '提供基础尺寸、基础样式、可选方向/周期样式与精度取整函数，供图案定义生成单元（tile）内的重复图元':
    'Provides base size, base style, optional directional/cyclic line styles, and rounding helper for emitting repeating primitives inside a tile',
  '提供基础尺寸、基础样式、已校验专属参数、局部线型解析函数与精度取整函数，供图案定义生成单元（tile）内的重复图元':
    'Provides base size, base style, validated pattern params, partial line-style resolver, and rounding helper for emitting repeating primitives inside a tile',
  '经 `paramsSchema` 解析校验后的图案专属参数对象类型':
    'Pattern-specific parameter object type validated by `paramsSchema`',
  '经 `paramsSchema` 校验后的图案专属参数': 'Pattern-specific parameters validated by `paramsSchema`',
  '相对当前基础线型解析局部线型覆盖（支持虚线简写优先级、相对色与嵌套绘制资源）':
    'Resolves a partial line-style override against the base line style (including dash preset precedence, contextual colors, and nested paints)',
  图案线条描边宽度: 'Stroke width for pattern lines',
  '可选的图案专属参数 Schema': 'Optional schema for pattern-specific parameters',
  '声明后在 resolve 阶段经 `parseProviderPayload` 解析校验并透传至 `context.params`；省略时仅接受省略或空 `params` 对象':
    'When declared, validated during resolve via `parseProviderPayload` and passed to `context.params`; when omitted, only omitted or empty `params` objects are accepted',
  '供注册表统一存储的填充图案定义（参数类型擦除为 `JsonObject`）':
    'Pattern definition stored in registries (with parameter type erased to `JsonObject`)',
  '定义图案的默认单元尺寸、可选参数 Schema 与局部重复图元生成逻辑；定义本身不进入 IR':
    'Defines a pattern’s default tile size, optional parameter schema, and local repeating motif emission logic; the definition itself is not stored in IR',
  '校验默认尺寸并声明填充图案定义，保留定义时的参数类型检查':
    'Validates `defaultSize` and declares a fill pattern definition while preserving parameter type checking',
  '填充图案名称、默认尺寸、可选参数 Schema 与绘制回调':
    'Pattern name, default size, optional parameter schema, and emission callback',
  '原定义对象，类型转换为可存入注册表的 `PatternDefinition`':
    'The original definition typed as a registrable `PatternDefinition`',
  '解析后的基础尺寸或间距（绘图坐标单位）；最终单元周期可由 `PatternEmitResult.tileSize` 覆盖':
    'Resolved base size or spacing in drawing units; final tile period may be overridden by `PatternEmitResult.tileSize`',
  "图案主色（CSS 颜色字符串，默认 `'currentColor'`）":
    "Primary pattern color (CSS color string, defaulting to `'currentColor'`)",
  '单元背景填充色（CSS 颜色字符串）；省略时背景透明':
    'Tile background fill color (CSS color string); transparent when omitted',
  '图案线条描边宽度，与圆点半径相互独立': 'Stroke width for pattern lines, independent of dot radius',
  '仅当用户在 `pattern.strokeWidth` 显式指定时存在；省略时由各图案自行决定默认值':
    'Present only when explicitly specified via `pattern.strokeWidth`; otherwise each pattern picks its own default',
  '已解析的描边虚线模式（已按显式值与 `dashed`/`dotted` 预设优先级合并）':
    'Resolved stroke dash pattern after merging explicit values with `dashed`/`dotted` presets',
  描边虚线起始偏移: 'Starting dash offset for pattern strokes',
  描边端帽形状: 'Stroke line cap style',
  描边拐角连接形状: 'Stroke line join style',
  已继承基础字段并解析预设的横向线条样式: 'Resolved horizontal line style inheriting base fields and presets',
  已继承基础字段并解析预设的纵向线条样式: 'Resolved vertical line style inheriting base fields and presets',
  已按索引展开并解析继承关系的线条样式周期: 'Expanded line style cycle with resolved inheritance by index',
  与当前编译共享的精度取整函数: 'Precision rounding helper shared with the active compilation',
  填充图案的扩展单元输出: 'Extended tile output from a pattern definition',
  '用于实际重复周期不同于 `context.size` 的图案（如多线周期）；编译器会校验并写入最终场景单元':
    'Used by patterns whose effective repeat period differs from `context.size` (such as multi-line cycles); validated and written to the scene tile by the compiler',
  '最终重复单元周期（绘图坐标单位），必须为有限正数':
    'Final repeating tile period in drawing units; must be a finite positive number',
  局部单元坐标系内的重复图元: 'Repeating primitives in local tile coordinates',
  '图案定义可返回默认周期的图元集合，或显式指定重复周期的 `PatternEmitResult`':
    'Pattern definitions may return primitives using the default period or a `PatternEmitResult` with an explicit tile period',
  校验默认尺寸并声明填充图案定义: 'Validates `defaultSize` and declares a fill pattern definition',
  '填充图案名称、默认尺寸与绘制回调': 'Pattern name, default size, and emission callback',
  原样返回图案定义: 'Returns the pattern definition unchanged',
  '显式 `defaultSize` 不是有限正数时抛出 `RetikzCoreError`':
    'Throws `RetikzCoreError` when an explicit `defaultSize` is not a finite positive number',
  "混合模式；省略或 `'normal'` 等价于普通 source-over 混合":
    "Blend mode; omitted or `'normal'` is equivalent to standard source-over blending",
  '填充绘制值（纯色、场景绘制资源引用或继承宿主描边）；省略表示不填充':
    'Fill paint value (solid color, scene paint resource reference, or inherited host stroke); omitted means no fill',
  '填充不透明度，范围 `[0, 1]`': 'Fill opacity in `[0, 1]`',
  '整体不透明度，范围 `[0, 1]`': 'Overall opacity in `[0, 1]`',
  '已解析的投影配置（预设已展开并与显式字段合并）；省略表示无投影':
    'Resolved drop shadow configuration (preset expanded and merged with explicit fields); omitted means no shadow',
  '描边绘制值（纯色、场景绘制资源引用或继承宿主描边）':
    'Stroke paint value (solid color, scene paint resource reference, or inherited host stroke)',
  '描边不透明度，范围 `[0, 1]`': 'Stroke opacity in `[0, 1]`',
  'W3C 分离式混合模式集合（16 种，SVG 与 Canvas 共有交集）':
    'W3C separable blend modes (16 modes, shared intersection of SVG and Canvas)',
  "为 SVG `mix-blend-mode` 与 Canvas `globalCompositeOperation` 的共有交集；`'normal'` 等价于省略，用于显式覆盖外层设置":
    "Shared intersection of SVG `mix-blend-mode` and Canvas `globalCompositeOperation`; `'normal'` equals omission and explicitly overrides inherited settings",
  '动画预设的公共配置项，各预设会在此基础上提供各自的默认时长与缓动':
    'Shared options for animation presets, each supplying its own default duration and easing',
  '首次播放前的延迟时长（毫秒）': 'Delay before first playback in milliseconds',
  '单次播放时长（毫秒）；省略时使用各预设默认值':
    'Duration of one playback cycle in milliseconds; uses each preset default when omitted',
  '缓动函数，支持具名预设、cubic-bezier 四元组或自定义注册名；省略时使用各预设默认值':
    'Easing function supporting named presets, cubic-bezier tuples, or registered names; uses each preset default when omitted',
  动画触发方式: 'Animation playback trigger',
  '`cameraTo` 镜头过渡预设的配置项': 'Options for the `cameraTo` camera transition preset',
  '起始视口区域 `[x, y, width, height]`': 'Starting viewport region `[x, y, width, height]`',
  '目标视口区域 `[x, y, width, height]`': 'Target viewport region `[x, y, width, height]`',
  '`colorShift` 变色预设的配置项': 'Options for the `colorShift` color transition preset',
  生效的颜色通道: 'Target color channel',
  起始颜色值: 'Starting color value',
  目标颜色值: 'Target color value',
  '渲染无关、可 JSON 序列化的时间轴动画轨道；关键帧使用绝对属性值':
    'Renderer-agnostic, JSON-serializable timeline animation track using absolute keyframe property values',
  '`loop` 循环包装函数的配置项': 'Options for the `loop` wrapper helper',
  "每次循环的播放方向（如 `'alternate'` 往返播放）":
    "Playback direction for each iteration (e.g., `'alternate'` for back-and-forth playback)",
  循环次数: 'Iteration count',
  '`scaleIn` 缩放入场预设的配置项': 'Options for the `scaleIn` scale-entrance preset',
  '起始缩放倍率，末帧固定为 `1`': 'Initial scale factor; final keyframe is fixed at `1`',
  '缩放变换支点；省略时默认以元素几何中心为支点':
    'Transform origin for scaling; defaults to the element geometric center when omitted',
  '`slideIn` 滑入预设的配置项': 'Options for the `slideIn` slide-entrance preset',
  滑入方向轴: 'Slide direction axis',
  '起始位移量，末帧固定归位到 `0`': 'Initial translation offset; final keyframe settles at `0`',
  '每次迭代的播放方向（与 Web Animations / CSS `animation-direction` 语义一致）':
    'Playback direction per iteration, matching Web Animations / CSS `animation-direction`',
  '具名缓动预设（与 CSS 缓动关键字一致）；轨道或关键帧也可使用三次贝塞尔四元组':
    'Named easing presets matching CSS keywords; tracks and keyframes may also specify a cubic-bezier tuple',
  '动画活动区间外的取值保持方式（与 Web Animations / CSS `animation-fill-mode` 语义一致）':
    'Value retention outside the active interval, matching Web Animations / CSS `animation-fill-mode`',
  内置可动画属性通道: 'Built-in animatable property channels',
  内置变换类可动画属性通道: 'Built-in transform animatable property channels',
  '`viewBox` 仅可用于场景根级动画（控制镜头）；`pathDraw` 表示 `[0, 1]` 路径绘制进度；`scale` 为均匀缩放，`scaleX` / `scaleY` 为单轴缩放；变换类通道（`scale`、`scaleX`、`scaleY`、`rotate`）的支点由轨道级 `origin` 指定，默认取元素几何中心':
    '`viewBox` is valid only on scene-root animations (camera control); `pathDraw` is stroke reveal progress in `[0, 1]`; `scale` is uniform scaling while `scaleX`/`scaleY` scale a single axis; transform channels (`scale`, `scaleX`, `scaleY`, `rotate`) use track-level `origin`, defaulting to the element geometric center',
  内置动画播放触发方式关键字: 'Built-in animation playback trigger keywords',
  '创建场景镜头过渡动画轨道，将根 `viewBox` 从 `from` 平滑移动到 `to`':
    'Creates a camera transition track that animates the root `viewBox` from `from` to `to`',
  '应挂在场景根级 `animations` 上使用': 'Intended for scene-root `animations`',
  "起止视口区域与可选动画配置；默认时长 `800ms`、缓动 `'ease-in-out'`":
    "Start/target viewport regions and optional animation settings; defaults to `800ms` duration and `'ease-in-out'` easing",
  '可直接挂入场景根 `animations` 的 `IRAnimationTrack`':
    'An `IRAnimationTrack` ready to attach to scene-root `animations`',
  '创建颜色过渡动画轨道，将填充或描边色从 `from` 过渡到 `to`':
    'Creates a color transition track animating fill or stroke color from `from` to `to`',
  '渲染层按 OKLCH 空间执行颜色插值': 'Renderers interpolate colors in OKLCH color space',
  "颜色起止值与可选动画配置；默认作用于 `'fill'` 通道、时长 `400ms`、缓动 `'ease-in-out'`":
    "Start/target colors and optional animation settings; defaults to `'fill'`, `400ms` duration, and `'ease-in-out'` easing",
  '可直接挂入 `animations` 的 `IRAnimationTrack`': 'An `IRAnimationTrack` ready to attach to `animations`',
  '创建描边绘制动画轨道，将路径绘制进度从 `0` 过渡到 `1`':
    'Creates a stroke-reveal track animating path draw progress from `0` to `1`',
  仅对带有描边的图形元素有效: 'Effective only on stroked graphic elements',
  "可选动画配置；默认时长 `600ms`、缓动 `'ease-in-out'`":
    "Optional animation settings; defaults to `600ms` duration and `'ease-in-out'` easing",
  '创建淡入动画轨道，将不透明度从 `0` 过渡到 `1`': 'Creates a fade-in track animating opacity from `0` to `1`',
  "可选动画配置；默认时长 `400ms`、缓动 `'ease-out'`":
    "Optional animation settings; defaults to `400ms` duration and `'ease-out'` easing",
  '为动画轨道叠加循环次数与播放方向，返回新轨道对象':
    'Wraps an animation track with iteration count and direction, returning a new track object',
  '原始动画轨道，不会被修改': 'Original animation track; left unmutated',
  "循环配置；默认无限循环（`'infinite'`）": "Loop options; defaults to infinite repetition (`'infinite'`)",
  '叠加循环属性后的新 `IRAnimationTrack`': 'A new `IRAnimationTrack` with loop properties applied',
  '创建缩放入场动画轨道，将缩放倍率从 `from` 均匀过渡到 `1`':
    'Creates a scale-in track animating uniform scale from `from` to `1`',
  "可选配置；默认 `from: 0.8`、时长 `400ms`、缓动 `'ease-out'`":
    "Optional settings; defaults to `from: 0.8`, `400ms` duration, and `'ease-out'` easing",
  '创建滑入动画轨道，沿水平或垂直方向从 `offset` 平移至 `0`':
    'Creates a slide-in track translating horizontally or vertically from `offset` to `0`',
  "可选配置；默认沿 `'x'` 轴、起始位移 `-20`、时长 `400ms`、缓动 `'ease-out'`":
    "Optional settings; defaults to `'x'` axis, `-20` offset, `400ms` duration, and `'ease-out'` easing",
  '为一组动画轨道按等差步长依次设置延迟，实现多元素错峰入场':
    'Applies arithmetic-step delays across a list of tracks for staggered entrances',
  '第 `i` 条轨道的延迟设为 `startMs + i * stepMs`，会覆盖各轨道原有的 `delay`，不修改输入数组与原轨道对象':
    'Sets track `i` delay to `startMs + i * stepMs`, overriding existing `delay` without mutating the input array or tracks',
  待编排的动画轨道列表: 'List of animation tracks to stagger',
  '相邻轨道之间的延迟间隔（毫秒）': 'Delay step between consecutive tracks in milliseconds',
  '第一条轨道的起始延迟（毫秒），默认 `0`': 'Initial delay for the first track in milliseconds; defaults to `0`',
  设置好延迟的新动画轨道数组: 'New array of animation tracks with staggered delays applied',
  'IR shadow 对象分支（预设投影或显式双轴偏移投影）':
    'IR shadow object branch (preset shadow or explicit dual-axis offsets)',
  '缓动函数，支持内置具名预设或 `cubic-bezier` 四元组；省略时使用各预设默认值':
    'Easing function supporting built-in named presets or a `cubic-bezier` quadruple; uses each preset default when omitted',
};

/** 缺少审阅后的中文说明翻译时阻止生成 */
export const translateVisualApiReference = (source: string): string => {
  const translated = translations[source];
  if (translated !== undefined) return translated;
  if (!/[\u3400-\u9fff]/u.test(source)) return source;

  throw new Error(`Missing visual API translation: ${source}`);
};
