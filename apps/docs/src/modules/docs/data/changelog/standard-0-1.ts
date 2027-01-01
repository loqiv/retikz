import type { Release } from '../types';

export const standardV01: Release = {
  minor: 'v0.1',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/standard',
      version: 'v0.1',
      description: {
        zh: '官方宿主无关绘图库：以 JSON-safe Tier 2 composite 保存常用绘图语义，并通过 Core composite registry 下沉为普通 Core IR。',
        en: 'The official framework-agnostic drawing library: JSON-safe Tier 2 composites preserve common drawing semantics and lower through the Core composite registry.',
      },
      highlights: [
        {
          label: {
            zh: '全新独立 Ribbon 流带复合图元（@retikz/standard/ribbon，ADR-048）',
            en: 'Standalone Ribbon composite (@retikz/standard/ribbon, ADR-048)',
          },
          content: {
            zh: '新增与 `Path` 彻底解耦的 `@retikz/standard/ribbon` 子入口（`RibbonSchema`、`createRibbon`、`ribbonDefinition`、`ribbonProvider` 及完整枚举常量），支持关键点分段混合曲线（`line`/`s-curve`/`smooth`/`chord`/`arc`）、6 类内置端面断面（`flat`/`square`/`round`/`arc`/`arrow`/`chevron`）、`normal`/`section` 双模式截面展开、局部描边（`all`/`edges`/`caps`）与三类结构互斥标签，替代原 `@retikz/extension` 中的 Path Ribbon。',
            en: 'Adds the standalone `@retikz/standard/ribbon` subpath (`RibbonSchema`, `createRibbon`, `ribbonDefinition`, `ribbonProvider`, and enum constants) decoupled from `Path`, supporting segmented curves (`line`/`s-curve`/`smooth`/`chord`/`arc`), 6 built-in end caps, `normal`/`section` cross-section expansion, partial strokes (`all`/`edges`/`caps`), and mutually exclusive labels, replacing the legacy Path Ribbon in `@retikz/extension`.',
          },
        },
        {
          label: {
            zh: 'BREAKING：统一工厂函数签名与自包含 ProviderContribution',
            en: 'BREAKING: unify factory signatures and self-contained ProviderContributions',
          },
          content: {
            zh: "`createSurface` 以及 `createArray`、`createChain`、`createMap`、`createMatrix`、`createQueue`、`createStack`、`createTree` 统一省略 `namespace` 与 `type` 并自动补齐 `'standard'` 与对应类型标识，与 `createGrid`/`createAxes`/`createLegend` 保持一致；同时导出 `surfaceProviderContribution`、`legendProviderContribution`、`blockProviderContribution` 与各集合 `*ProviderContribution`，让 `@retikz/standard-vanilla` 不再直接依赖 `@retikz/extension` 与 `@retikz/layout`。",
            en: "`createSurface` and all seven collection factories (`createArray`, `createChain`, `createMap`, `createMatrix`, `createQueue`, `createStack`, `createTree`) now omit `namespace` and `type` and auto-fill `'standard'` and their composite type, matching `createGrid`/`createAxes`/`createLegend`. `@retikz/standard` also exports self-contained `*ProviderContribution` objects so `@retikz/standard-vanilla` no longer depends directly on `@retikz/extension` or `@retikz/layout`.",
          },
        },
        {
          label: {
            zh: 'BREAKING：直接计算面板外框',
            en: 'BREAKING: compute Surface frames directly',
          },
          content: {
            zh: '移除 compileSurface 和 compileSurfaceContent。InputSurfaceFrame 只描述盒模型与装饰。先用 calculateSurfaceContentProposal 扣除边距，再把选中内容的占位与槽尺寸交给 layoutSurfaceFrame，不需要额外包装组件。',
            en: 'Removed compileSurface and compileSurfaceContent. InputSurfaceFrame describes the box and decoration. Use calculateSurfaceContentProposal to subtract padding and pass the selected allocation and slot size to layoutSurfaceFrame without adding a wrapper component.',
          },
        },
        {
          label: {
            zh: 'BREAKING：离散图例组合布局',
            en: 'BREAKING: discrete legend composition',
          },
          content: {
            zh: '离散图例采用 Flex 排标题、Track 排正文。直接编译非空离散图例需同时注册 `trackLayoutDefinition`；`items` 仅保留 key 和 sourceIndex，逐槽几何改由 Track 产物提供。Plot 的 `createPlotCompositeDefinitions` 追加 Track 定义。',
            en: 'Discrete legends use Flex for the title and Track for the body. Direct compilation of nonempty items requires `trackLayoutDefinition`. Items retain only key and sourceIndex; inspect the Track artifact for slots. Plot’s `createPlotCompositeDefinitions` now includes Track as its third definition.',
          },
        },
        {
          label: { zh: '匿名树节点 ID', en: 'Anonymous tree node IDs' },
          content: {
            zh: '树内匿名节点的 ID 与显式 ID 冲突时，改用 `:1`、`:2` 等数字后缀，不再重复追加 `-`。外部引用请使用显式 ID。',
            en: 'When an anonymous tree node ID conflicts with an explicit ID, it now uses `:1`, `:2`, and so on instead of repeated hyphens. Use explicit IDs for external references.',
          },
        },
        {
          label: { zh: 'Tree 树', en: 'Tree' },
          content: {
            zh: '新增静态 Tree：root 支持文字叶节点与递归对象配置，圆形文字节点、空子槽、四向子树包络排列及可定制父子连接；支持真实节点引用、React、Vanilla 和双语交互文档。',
            en: 'Adds static Tree with a root input accepting text leaves and configured recursive nodes, circular text nodes, missing child slots, four-direction subtree layout, customizable connections, true node references, React/Vanilla APIs, and bilingual interactive docs.',
          },
        },
        {
          label: { zh: 'Queue 队列', en: 'Queue' },
          content: {
            zh: '新增 Queue 静态队列：三种输入、四向排列、两端开放边框、可定制进出直线箭头、单格样式与 id 引用，提供 React、Vanilla 和双语交互文档；入队出队状态由外部管理。',
            en: 'Adds static Queue presentation with three inputs, four directions, open ends, customizable incoming/outgoing straight arrows, per-cell styles and ids, React/Vanilla APIs and bilingual interactive docs. Queue operations remain external.',
          },
        },
        {
          label: { zh: 'Stack 栈', en: 'Stack' },
          content: {
            zh: '新增Stack静态栈：三种输入、四向堆叠、开放border与独立padding、可定制进出折线箭头、逐格样式和id引用；React、Vanilla及双语交互文档同步接入，不管理push/pop状态。',
            en: 'Adds static Stack presentation with three input forms, four directions, an open border, independent padding, customizable incoming/outgoing bent arrows, per-cell styles and ids, with React/Vanilla APIs and bilingual interactive docs. Push/pop state remains external.',
          },
        },
        {
          label: { zh: 'Chain 串并联', en: 'Chain series-parallel composition' },
          content: {
            zh: '新增 Chain：显式结构、JSON 数据和三种骨架表示；支持递归分叉与汇合、两层对齐、正交连接及任意单元内容。React、Vanilla 与双语交互文档同步接入。',
            en: 'Adds Chain with explicit structures, JSON data, and three skeleton forms, nested branches and joins, independent alignment controls, orthogonal connections, and arbitrary cell content, with React, Vanilla, and bilingual interactive docs.',
          },
        },
        {
          label: { zh: 'Matrix 矩阵', en: 'Matrix' },
          content: {
            zh: '新增 Matrix：二维 items、JSON data 与 skeleton 三种输入，按行列共享轨道尺寸，支持独立索引、单格引用、嵌套内容与 React / Vanilla 入口。',
            en: 'Adds Matrix with rectangular items, JSON data and skeleton inputs, shared row/column tracks, independent indices, cell references, nested content, and React/Vanilla APIs.',
          },
        },
        {
          label: { zh: 'BREAKING：Array 统一命名', en: 'BREAKING: Array naming' },
          content: {
            zh: 'List 更名为 Array，配套组件、工厂、类型、Schema 和定义同步更名。IR type 与 dataExpand 选项由 list 改为 array，文档路由改为 /library/standard/collection/array；不保留旧名或旧路由。绘制与布局行为不变。',
            en: 'List is renamed to Array together with its components, factories, types, schemas, and definitions. The IR type and dataExpand option change from list to array, and the documentation route becomes /library/standard/collection/array. Old names and routes are removed; drawing and layout behavior are unchanged.',
          },
        },
        {
          label: { zh: '集合示意骨架', en: 'Collection skeletons' },
          content: {
            zh: 'Array / Map 新增 skeleton 入口：Array 用 count 或 labels 描述空格和格内符号，Map 用 keys 描述符号键与空值格；与 data、显式结构及 JSX children 互斥。显式单元格可省略内容，Map 键值角色仍必填。Array 的 index.labels 提供独立的格外标号，可与格内符号同时使用；显示文字不推导身份。',
            en: 'Array / Map add skeleton inputs: Array uses count or labels for empty cells and inside symbols, while Map uses keys for symbolic keys and contentless values. Skeletons exclude data, explicit cells, and JSX children. Explicit cells may omit content; Map roles remain required. Array index.labels provides independent outside labels alongside inside symbols, without inferring identities from display text.',
          },
        },
        {
          label: { zh: 'BREAKING：嵌套数据展开', en: 'BREAKING: nested data expansion' },
          content: {
            zh: "Array / Map 使用 dataExpand 统一选择嵌套对象与数组的呈现：true 默认全部展开，false 全部显示为 JSON 文本，数组选择 map / array。根结构不变，空结构保留字面量。移除 dataObjectDisplay；原 map 改用 true，原 text 改用 ['array']，不保留兼容字段。",
            en: "Array / Map use dataExpand for nested objects and arrays: true expands all by default, false renders JSON text, and an array selects map/array. Root structures remain intact and empty structures stay literal. dataObjectDisplay is removed: replace map with true and text with ['array']; no compatibility field is retained.",
          },
        },
        {
          label: { zh: 'Array 内容宽度', en: 'Array content width' },
          content: {
            zh: 'Array 的整体或单格 layout.width 可设为 content，使每格按自身内容自然宽度加内边距定宽；data 模式下还会沿自动生成的数据树传给后代 Array。auto 仍使用全组最大宽度，单格设置优先。Map 的宽度模式不变。',
            en: 'Array layout.width accepts content on the whole Array or an individual cell, sizing each cell to its own natural content width plus padding; in data mode it also passes through the generated data tree to descendant Arrays. auto still uses the shared maximum, and cell settings take precedence. Map width modes are unchanged.',
          },
        },
        {
          label: { zh: 'BREAKING：Array 索引配置', en: 'BREAKING: Array index configuration' },
          content: {
            zh: 'Array 统一使用 index 配置索引，支持横排上下、竖排左右位置与独立文本样式。showIndex 迁移为 index 布尔值；同时设置起点时改为 index: { start }，隐藏时使用 false。position 默认为 before，可设 after；索引 font 按字段继承整体字体，不影响单格尺寸。旧 showIndex / indexStart 字段不再接受。',
            en: 'Array uses index for visibility, positions above/below rows or left/right of columns, and independent text styles. Replace showIndex with a boolean index; use index: { start } to enable numbering with a starting value, or false to hide it. Position defaults to before and also accepts after. Index font fields inherit the shared font without changing cell dimensions. The old showIndex / indexStart fields are no longer accepted.',
          },
        },
        {
          label: { zh: '拓展包拆分', en: 'Extension package split' },
          content: {
            zh: '节点形状、箭头、裁剪、流带与动画预设迁入 @retikz/extension，Standard 保留展现与形状复合组件。使用这些扩展时统一从 Extension 根入口导入；Standard 组件所需的扩展依赖继续自动随组件贡献。',
            en: 'Node shapes, arrows, clips, ribbons, and animation presets move to @retikz/extension. Standard retains presentation and shape composites. Import extensions from the Extension root; Standard components continue contributing their required dependencies.',
          },
        },
        {
          label: { zh: 'Array / Map', en: 'Array / Map' },
          content: {
            zh: 'Array / Map 新增与 Node 默认样式一致的容器 label，支持单个与多个附属标签，不扩大 allocation。Array / Map 新增 data 属性，递归呈现 JSON 数组与对象，保留紧凑 Source 且不推导单元格 id。新增一维 Array 与两列键值 Map，支持整体、角色与单元格样式覆盖、间距和尺寸设置，以及可引用的单元格。Array 的 items 字符串默认只作为 content，可用 cellIdMode 选择 explicit / string / index；index 模式配合 Array id 与 getArrayCellId 为直属格按零基下标寻址，显式 id 作为同一图元和空间记录的别名。Map 的键值角色样式归入 style.key / value，布局归入 layout.key / value；layout.width / height 支持整体、键值角色和单格覆盖，固定尺寸默认裁切溢出。React 支持纯文本数据与 ArrayItem / MapEntry 组合入口，文本简写保留在持久化 IR 中，由 Standard 编译时展开；三种入口共用内容自然测量、直接排布与 replay 编译路径，复用 Surface 几何，避免嵌套布局重复探测。文档新增双语用法并复用于 Node 命名引用原理图。',
            en: 'Array / Map add container labels with Node defaults, supporting one or multiple annotations without enlarging allocation. Array / Map now accept data for recursive JSON arrays and objects, preserving compact Source without inferred cell ids. Adds one-dimensional Array and two-column key/value Map with shared, role and cell style overrides, spacing, dimensions and referenceable cells. Array item strings supply content only by default; cellIdMode selects explicit, string, or index identities. Index mode uses the Array id and getArrayCellId for zero-based direct-cell references, retaining explicit ids as aliases of the same geometry and spatial record. Map groups role styles under style.key / value and role layout under layout.key / value; layout.width / height support shared, role and cell overrides, with clipping by default for fixed cells. React supports text data and ArrayItem / MapEntry composition; text shorthand stays compact in persisted IR and expands during Standard compilation. All entry points share natural content measurement, direct placement and replay with reused Surface geometry, avoiding repeated probes through nested layouts, with bilingual guides and Node namespace diagrams.',
          },
        },
        {
          label: { zh: '形状迁移', en: 'Shape migration' },
          content: {
            zh: '新增 Circle、Ellipse、Rectangle、RegularPolygon、Star、Arc、Sector 的持久化 composite。形状从三包 /shape 子入口导出，节点形状扩展迁至 @retikz/extension。Vanilla 统一使用 shape.xxx，React 组件来自 @retikz/standard-react/shape；几何约束与 provider 按需装配共用同一契约。',
            en: 'Adds persistent Circle, Ellipse, Rectangle, RegularPolygon, Star, Arc and Sector composites. Shape APIs use dedicated /shape subpaths; node extensions move to @retikz/extension. Vanilla uses shape.xxx and React components come from @retikz/standard-react/shape, sharing geometry validation and on-demand providers.',
          },
        },
        {
          label: { zh: '首批语义 composite', en: 'First semantic composites' },
          content: {
            zh: '`Grid`、`Axes`、`Frame` 与 `Legend` 分别保存规则网格、静态数学坐标轴、带 Node-like header 的可视分组，以及已解析样本与含义的对应关系；lowering 后只产生既有 Core Scene primitives。',
            en: '`Grid`, `Axes`, `Frame`, and `Legend` preserve rule-based grids, static mathematical axes, bordered groups with Node-like headers, and resolved sample-to-meaning mappings; lowering emits only existing Core Scene primitives.',
          },
        },
        {
          label: { zh: '显式能力装载', en: 'Explicit capability loading' },
          content: {
            zh: '每项能力直接提供 Definition；宿主通过对应 Core compile options 或 provider contribution 选择当前图需要的 definitions。所有入口都复用 Core registry，不建立全局注册或第二套冲突规则。',
            en: 'Each capability directly provides a Definition; hosts select the definitions needed by the current figure through the corresponding Core compile options or provider contributions. Every path reuses the Core registry without global registration or a second conflict model.',
          },
        },
      ],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：新增独立 Ribbon 复合图元（ADR-048），统一 Input*Config 命名并适配 Kernel 0.6.0-alpha.3',
            en: 'Enter RC (frozen public API): add standalone Ribbon composite (ADR-048), unify Input*Config naming, and align with Kernel 0.6.0-alpha.3',
          },
          items: [
            {
              label: {
                zh: '新增 @retikz/standard/ribbon 独立流带复合图元并优化拟合与局部描边（ADR-048）',
                en: 'Add standalone @retikz/standard/ribbon composite with optimized fitting and partial strokes (ADR-048)',
              },
              content: {
                zh: '新增 `@retikz/standard/ribbon` 子入口，提供独立持久化契约、分段曲线、6 类内置端面、双模式截面展开、互斥联合标签与随包 Skill 参考；优化碰撞裁剪、单遍曲率拟合及 `edges`/`caps` 单路径局部描边。',
                en: 'Adds the `@retikz/standard/ribbon` subpath with standalone IR schemas, segmented curves, 6 built-in caps, dual cross-section modes, mutually exclusive labels, bundled Skill docs, and optimized crossing pruning, single-pass curvature fitting, and single-path partial strokes.',
              },
            },
            {
              label: {
                zh: 'BREAKING：统一工厂输入为 Input*Config 与 CollectionIndexConfigSchema 并适配 Kernel 0.6.0-alpha.3',
                en: 'BREAKING: unify factory inputs as Input*Config and CollectionIndexConfigSchema; align with Kernel 0.6.0-alpha.3',
              },
              content: {
                zh: '将 `createXxx` 输入类型统一收敛为 `Input*Config`，`CollectionIndexOptionsSchema`/`IRArrayIndexOptions` 改为 `CollectionIndexConfigSchema`/`IRArrayIndex`；同步适配 Kernel `0.6.0-alpha.3` 全局 Theme/Token/Classes、正交样式级联与移除自定义 Path，并通过首次 RC 公开面与 JSDoc 核验。',
                en: 'Standardizes `createXxx` inputs to `Input*Config` and renames `CollectionIndexOptionsSchema`/`IRArrayIndexOptions` to `CollectionIndexConfigSchema`/`IRArrayIndex`; aligns with Kernel `0.6.0-alpha.3` Theme/Tokens/Classes and custom-path removal, passing first-RC public API and JSDoc audits.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: 'BREAKING：简化 Legend 契约、拆分 StandardType 枚举、统一代码实体链路与主题色传播，随包提供绘图 Skill',
            en: 'BREAKING: simplify Legend contracts, split StandardType enums, unify code-entity/theme accent pipelines, and bundle drawing Skill',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：简化 Legend 契约并移除 LegendArtifact',
                en: 'BREAKING: simplify Legend contracts and remove LegendArtifact',
              },
              content: {
                zh: '`LegendItemSchema` 与 `LegendTickSchema` 的 `key` 改为可选并在 resolve 阶段自动补齐容器内唯一键；`title`、`items[].label` 与 `ticks[].label` 支持纯文本字符串简写；移除无消费方的 `LegendArtifact` 契约与产物产出。',
                en: 'Makes `key` optional on `LegendItemSchema` and `LegendTickSchema` with deterministic container-local generation, adds plain-string shorthand for `title` and `label`, and removes the unused `LegendArtifact` contract and output.',
              },
            },
            {
              label: {
                zh: 'BREAKING：按四族拆分 StandardType 枚举并收紧弧扇 Schema',
                en: 'BREAKING: split StandardType by component family and tighten Arc/Sector schemas',
              },
              content: {
                zh: '按 `presentation`、`collection`、`shape`、`block` 四个组件家族拆分并导出 `StandardType` 枚举；统一 `defineCodeBlock` 槽位传递并将全部内置代码实体收归统一链路；Block/Cell 主题强调色改用 Core `CompositeContextKey` 传播；收紧 Arc/Sector Schema 契约并补齐 Tree/Chain 诊断定位上下文。',
                en: 'Splits and exports `StandardType` across the four component families, unifies `defineCodeBlock` slot forwarding across all built-in code entities, propagates Block/Cell theme accents via Core `CompositeContextKey`, tightens Arc/Sector schemas, and adds Tree/Chain diagnostic context.',
              },
            },
            {
              label: {
                zh: '随包提供绘图 Skill 并适配 Kernel 0.6.0-alpha.1',
                en: 'Bundle drawing Skill and align with Kernel 0.6.0-alpha.1',
              },
              content: {
                zh: '随包提供 `retikz-standard` 绘图 Skill、组件目录与可运行示例，精炼 Schema 中文说明并同步适配 Kernel 0.6.0-alpha.1。',
                en: 'Bundles the `retikz-standard` Skill, component catalog, and runnable examples, refines schema descriptions, and aligns with Kernel 0.6.0-alpha.1.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增可组合 Block 与代码实体、三阶段 Surface、离散图例重构与导出面收敛，适配 Kernel 0.5.0',
            en: 'Enter Beta: add composable Block and code entities, 3-stage Surface, Track-based discrete legends, and export tightening for Kernel 0.5.0',
          },
          items: [
            {
              label: {
                zh: '新增 `/block` 可组合结构块与代码卡片实体',
                en: 'Add `/block` composable blocks and code entity cards',
              },
              content: {
                zh: '新增 `@retikz/standard/block` 子入口，提供 `Block` / `BlockHeader` / `BlockContent` / `BlockFooter` / `BlockSection` / `BlockField`（支持 `in`/`out` 首行连线锚点）及 `TypeBlock`、`ObjectBlock`、`ClassBlock`、`InstanceBlock`、`FunctionBlock`、`PackageBlock`、`ModuleBlock` 代码实体。',
                en: 'Adds the `@retikz/standard/block` subpath with `Block`, `BlockHeader`, `BlockContent`, `BlockFooter`, `BlockSection`, `BlockField` (supporting `in`/`out` first-line anchors), and `TypeBlock`, `ObjectBlock`, `ClassBlock`, `InstanceBlock`, `FunctionBlock`, `PackageBlock`, and `ModuleBlock` code entities.',
              },
            },
            {
              label: {
                zh: 'BREAKING：统一 defaultXxx 命名、离散图例改用 Track、移除 Frame 与旧 Surface 入口',
                en: 'BREAKING: unify defaultXxx naming, compose legends with Track, and remove Frame / legacy Surface APIs',
              },
              content: {
                zh: '集合与树默认配置统一改为 `defaultCell` / `defaultNode` / `defaultConnection`；离散图例改由 Flex + `TrackLayout` 组合；适配 Kernel 三阶段并以 `calculateSurfaceContentProposal`/`layoutSurfaceFrame` 替代 `compileSurface`/`compileSurfaceContent`；移除 `Frame`、`surfaceChild` 及冗余导出，树匿名节点冲突改用 `:N` 后缀。',
                en: 'Renames collection/tree defaults to `defaultCell`/`defaultNode`/`defaultConnection`; composes discrete legends via Flex + `TrackLayout`; adopts Kernel 3-stage layout with `calculateSurfaceContentProposal`/`layoutSurfaceFrame` replacing `compileSurface`/`compileSurfaceContent`; removes `Frame`, `surfaceChild`, and unused exports; uses `:N` suffixes for colliding anonymous tree IDs.',
              },
            },
          ],
        },
        {
          version: 'alpha.6',
          date: '2026-10-08',
          summary: {
            zh: 'Tree 树；Queue 队列；Stack 栈；Chain 串并联；Matrix 矩阵；BREAKING：Array 统一命名；集合示意骨架；BREAKING：嵌套数据展开；Array 内容宽度；BREAKING：Array 索引配置；拓展包拆分；Array / Map；形状迁移',
            en: 'Tree; Queue; Stack; Chain series-parallel composition; Matrix; BREAKING: Array naming; Collection skeletons; BREAKING: nested data expansion; Array content width; BREAKING: Array index configuration; Extension package split; Array / Map; Shape migration',
          },
          items: [
            {
              label: {
                zh: 'Tree 树',
                en: 'Tree',
              },
              content: {
                zh: '新增静态 Tree：root 支持文字叶节点与递归对象配置，圆形文字节点、空子槽、四向子树包络排列及可定制父子连接；支持真实节点引用、React、Vanilla 和双语交互文档。',
                en: 'Adds static Tree with a root input accepting text leaves and configured recursive nodes, circular text nodes, missing child slots, four-direction subtree layout, customizable connections, true node references, React/Vanilla APIs, and bilingual interactive docs.',
              },
            },
            {
              label: {
                zh: 'Queue 队列',
                en: 'Queue',
              },
              content: {
                zh: '新增 Queue 静态队列：三种输入、四向排列、两端开放边框、可定制进出直线箭头、单格样式与 id 引用，提供 React、Vanilla 和双语交互文档；入队出队状态由外部管理。',
                en: 'Adds static Queue presentation with three inputs, four directions, open ends, customizable incoming/outgoing straight arrows, per-cell styles and ids, React/Vanilla APIs and bilingual interactive docs. Queue operations remain external.',
              },
            },
            {
              label: {
                zh: 'Stack 栈',
                en: 'Stack',
              },
              content: {
                zh: '新增Stack静态栈：三种输入、四向堆叠、开放border与独立padding、可定制进出折线箭头、逐格样式和id引用；React、Vanilla及双语交互文档同步接入，不管理push/pop状态。',
                en: 'Adds static Stack presentation with three input forms, four directions, an open border, independent padding, customizable incoming/outgoing bent arrows, per-cell styles and ids, with React/Vanilla APIs and bilingual interactive docs. Push/pop state remains external.',
              },
            },
            {
              label: {
                zh: 'Chain 串并联',
                en: 'Chain series-parallel composition',
              },
              content: {
                zh: '新增 Chain：显式结构、JSON 数据和三种骨架表示；支持递归分叉与汇合、两层对齐、正交连接及任意单元内容。React、Vanilla 与双语交互文档同步接入。',
                en: 'Adds Chain with explicit structures, JSON data, and three skeleton forms, nested branches and joins, independent alignment controls, orthogonal connections, and arbitrary cell content, with React, Vanilla, and bilingual interactive docs.',
              },
            },
            {
              label: {
                zh: 'Matrix 矩阵',
                en: 'Matrix',
              },
              content: {
                zh: '新增 Matrix：二维 items、JSON data 与 skeleton 三种输入，按行列共享轨道尺寸，支持独立索引、单格引用、嵌套内容与 React / Vanilla 入口。',
                en: 'Adds Matrix with rectangular items, JSON data and skeleton inputs, shared row/column tracks, independent indices, cell references, nested content, and React/Vanilla APIs.',
              },
            },
            {
              label: {
                zh: 'BREAKING：Array 统一命名',
                en: 'BREAKING: Array naming',
              },
              content: {
                zh: 'List 更名为 Array，配套组件、工厂、类型、Schema 和定义同步更名。IR type 与 dataExpand 选项由 list 改为 array，文档路由改为 /library/standard/collection/array；不保留旧名或旧路由。绘制与布局行为不变。',
                en: 'List is renamed to Array together with its components, factories, types, schemas, and definitions. The IR type and dataExpand option change from list to array, and the documentation route becomes /library/standard/collection/array. Old names and routes are removed; drawing and layout behavior are unchanged.',
              },
            },
            {
              label: {
                zh: '集合示意骨架',
                en: 'Collection skeletons',
              },
              content: {
                zh: 'Array / Map 新增 skeleton 入口：Array 用 count 或 labels 描述空格和格内符号，Map 用 keys 描述符号键与空值格；与 data、显式结构及 JSX children 互斥。显式单元格可省略内容，Map 键值角色仍必填。Array 的 index.labels 提供独立的格外标号，可与格内符号同时使用；显示文字不推导身份。',
                en: 'Array / Map add skeleton inputs: Array uses count or labels for empty cells and inside symbols, while Map uses keys for symbolic keys and contentless values. Skeletons exclude data, explicit cells, and JSX children. Explicit cells may omit content; Map roles remain required. Array index.labels provides independent outside labels alongside inside symbols, without inferring identities from display text.',
              },
            },
            {
              label: {
                zh: 'BREAKING：嵌套数据展开',
                en: 'BREAKING: nested data expansion',
              },
              content: {
                zh: "Array / Map 使用 dataExpand 统一选择嵌套对象与数组的呈现：true 默认全部展开，false 全部显示为 JSON 文本，数组选择 map / array。根结构不变，空结构保留字面量。移除 dataObjectDisplay；原 map 改用 true，原 text 改用 ['array']，不保留兼容字段。",
                en: "Array / Map use dataExpand for nested objects and arrays: true expands all by default, false renders JSON text, and an array selects map/array. Root structures remain intact and empty structures stay literal. dataObjectDisplay is removed: replace map with true and text with ['array']; no compatibility field is retained.",
              },
            },
            {
              label: {
                zh: 'Array 内容宽度',
                en: 'Array content width',
              },
              content: {
                zh: 'Array 的整体或单格 layout.width 可设为 content，使每格按自身内容自然宽度加内边距定宽；data 模式下还会沿自动生成的数据树传给后代 Array。auto 仍使用全组最大宽度，单格设置优先。Map 的宽度模式不变。',
                en: 'Array layout.width accepts content on the whole Array or an individual cell, sizing each cell to its own natural content width plus padding; in data mode it also passes through the generated data tree to descendant Arrays. auto still uses the shared maximum, and cell settings take precedence. Map width modes are unchanged.',
              },
            },
            {
              label: {
                zh: 'BREAKING：Array 索引配置',
                en: 'BREAKING: Array index configuration',
              },
              content: {
                zh: 'Array 统一使用 index 配置索引，支持横排上下、竖排左右位置与独立文本样式。showIndex 迁移为 index 布尔值；同时设置起点时改为 index: { start }，隐藏时使用 false。position 默认为 before，可设 after；索引 font 按字段继承整体字体，不影响单格尺寸。旧 showIndex / indexStart 字段不再接受。',
                en: 'Array uses index for visibility, positions above/below rows or left/right of columns, and independent text styles. Replace showIndex with a boolean index; use index: { start } to enable numbering with a starting value, or false to hide it. Position defaults to before and also accepts after. Index font fields inherit the shared font without changing cell dimensions. The old showIndex / indexStart fields are no longer accepted.',
              },
            },
            {
              label: {
                zh: '拓展包拆分',
                en: 'Extension package split',
              },
              content: {
                zh: '节点形状、箭头、裁剪、流带与动画预设迁入 @retikz/extension，Standard 保留展现与形状复合组件。使用这些扩展时统一从 Extension 根入口导入；Standard 组件所需的扩展依赖继续自动随组件贡献。',
                en: 'Node shapes, arrows, clips, ribbons, and animation presets move to @retikz/extension. Standard retains presentation and shape composites. Import extensions from the Extension root; Standard components continue contributing their required dependencies.',
              },
            },
            {
              label: {
                zh: 'Array / Map',
                en: 'Array / Map',
              },
              content: {
                zh: 'Array / Map 新增与 Node 默认样式一致的容器 label，支持单个与多个附属标签，不扩大 allocation。Array / Map 新增 data 属性，递归呈现 JSON 数组与对象，保留紧凑 Source 且不推导单元格 id。新增一维 Array 与两列键值 Map，支持整体、角色与单元格样式覆盖、间距和尺寸设置，以及可引用的单元格。Array 的 items 字符串默认只作为 content，可用 cellIdMode 选择 explicit / string / index；index 模式配合 Array id 与 getArrayCellId 为直属格按零基下标寻址，显式 id 作为同一图元和空间记录的别名。Map 的键值角色样式归入 style.key / value，布局归入 layout.key / value；layout.width / height 支持整体、键值角色和单格覆盖，固定尺寸默认裁切溢出。React 支持纯文本数据与 ArrayItem / MapEntry 组合入口，文本简写保留在持久化 IR 中，由 Standard 编译时展开；三种入口共用内容自然测量、直接排布与 replay 编译路径，复用 Surface 几何，避免嵌套布局重复探测。文档新增双语用法并复用于 Node 命名引用原理图。',
                en: 'Array / Map add container labels with Node defaults, supporting one or multiple annotations without enlarging allocation. Array / Map now accept data for recursive JSON arrays and objects, preserving compact Source without inferred cell ids. Adds one-dimensional Array and two-column key/value Map with shared, role and cell style overrides, spacing, dimensions and referenceable cells. Array item strings supply content only by default; cellIdMode selects explicit, string, or index identities. Index mode uses the Array id and getArrayCellId for zero-based direct-cell references, retaining explicit ids as aliases of the same geometry and spatial record. Map groups role styles under style.key / value and role layout under layout.key / value; layout.width / height support shared, role and cell overrides, with clipping by default for fixed cells. React supports text data and ArrayItem / MapEntry composition; text shorthand stays compact in persisted IR and expands during Standard compilation. All entry points share natural content measurement, direct placement and replay with reused Surface geometry, avoiding repeated probes through nested layouts, with bilingual guides and Node namespace diagrams.',
              },
            },
            {
              label: {
                zh: '形状迁移',
                en: 'Shape migration',
              },
              content: {
                zh: '新增 Circle、Ellipse、Rectangle、RegularPolygon、Star、Arc、Sector 的持久化 composite。形状从三包 /shape 子入口导出，节点形状扩展迁至 @retikz/extension。Vanilla 统一使用 shape.xxx，React 组件来自 @retikz/standard-react/shape；几何约束与 provider 按需装配共用同一契约。',
                en: 'Adds persistent Circle, Ellipse, Rectangle, RegularPolygon, Star, Arc and Sector composites. Shape APIs use dedicated /shape subpaths; node extensions move to @retikz/extension. Vanilla uses shape.xxx and React components come from @retikz/standard-react/shape, sharing geometry validation and on-demand providers.',
              },
            },
          ],
        },
        {
          version: 'alpha.5',
          date: '2026-09-14',
          summary: {
            zh: '新增 straightBarb，统一箭头后缘几何，并同步稀疏 Source 与精确 schema 解析。',
            en: 'Adds straightBarb, unifies arrow back geometry, and aligns sparse Source with exact-schema parsing.',
          },
          items: [
            {
              label: { zh: 'straightBarb 与箭头后缘', en: 'straightBarb and arrow backs' },
              content: {
                zh: '/arrow 新增 straightBarb，继承路径描边并支持端点双向放置。所有箭头 Definition 补齐 backX，与 Core endpointOverlap 使用同一几何契约。',
                en: 'The /arrow entry adds straightBarb with inherited path strokes and placement at either endpoint. All arrow Definitions provide backX and share Core endpointOverlap geometry.',
              },
            },
            {
              label: {
                zh: 'BREAKING：profile transform 结果直接消费',
                en: 'BREAKING: profile transform results are consumed directly',
              },
              content: {
                zh: '自定义 Ribbon width profile 的 `paramsSchema` transform 结果直接进入 resolver，不再被第二道通用 JSON schema 复核；没有 `paramsSchema` 的 Definition 仍以 `JsonObjectSchema` 作为唯一输入边界。',
                en: 'A custom Ribbon width profile now passes its `paramsSchema` transform result directly to the resolver without a second generic JSON-schema check. Definitions without `paramsSchema` continue to use `JsonObjectSchema` as their sole input boundary.',
              },
            },
            {
              label: { zh: 'Node.js 22', en: 'Node.js 22' },
              content: {
                zh: '最低 Node.js 版本调整为 22.12.0。',
                en: 'The minimum Node.js version is now 22.12.0.',
              },
            },
            {
              label: { zh: 'BREAKING：保留稀疏 Source', en: 'BREAKING: preserve sparse Source' },
              content: {
                zh: 'Standard factory 与适配器保留作者输入，默认值统一在领域 resolve 补全，并适配 Core style / layout 分组。',
                en: 'Standard factories and adapters preserve authored input, complete defaults during domain resolution, and align with Core style/layout groups.',
              },
            },
          ],
        },
        {
          version: 'alpha.4',
          date: '2026-08-28',
          summary: {
            zh: '补充五种可容纳内容的通用图式 Shape、八种 Standard 端点 marker，并修复圆柱近端端盖填充。',
            en: 'Adds five content-bearing diagram Shapes, eight Standard endpoint markers, and correct near-cap fill for cylinders.',
          },
          items: [
            {
              label: { zh: '参数化图式 Shape', en: 'Parameterized diagram Shapes' },
              content: {
                zh: '`@retikz/standard/shape` 新增 trapezoid、parallelogram、默认单侧固定肩深为 12 user units 的长 hexagon、cylinder 与无内部端盖弧的 ellipticCapsule。Hexagon 的 `shoulderRatio` 已由 `shoulderDepth` 取代，使内容变宽时尖角不再同比增长。五项都通过独立 Definition 与静态 provider 提供，并让内容外接、boundary、connection envelope 与缩放使用同一最终轮廓；Cylinder 端盖分隔弧不再挖空近端填充。',
                en: '`@retikz/standard/shape` adds trapezoid, parallelogram, an elongated hexagon with a fixed default shoulder depth of 12 user units per side, cylinder, and ellipticCapsule without an internal cap divider. Hexagon replaces `shoulderRatio` with `shoulderDepth`, so its tips no longer grow with wider content. Each ships as its own Definition and static provider, with content circumscription, boundaries, connection envelopes, and scaling derived from the same final contour; the Cylinder cap divider no longer cuts a hole out of the near-cap fill.',
              },
            },
            {
              label: { zh: '开放描边端点', en: 'Open stroke endpoints' },
              content: {
                zh: '`@retikz/standard/arrow` 新增 bar 与 crowFoot。两者都继承路径描边、支持 Core 的 length、width、lineWidth、color 与 opacity，并在 start、end、反向和双端路径上沿用统一 marker 放置与 shrink。',
                en: '`@retikz/standard/arrow` adds bar and crowFoot. Both inherit path strokes, support Core length, width, lineWidth, color, and opacity, and share marker placement and shrink across start, end, reversed, and double-ended paths.',
              },
            },
            {
              label: { zh: '几何端点补充', en: 'Additional geometry endpoints' },
              content: {
                zh: '`diamond` / `openDiamond` 改为 2:1 扁菱形，并新增 `kite` / `openKite` 与 `square` / `openSquare`。实心与空心版本分别使用 fill 与 stroke，同时继续复用 Core 的独立 length / width 缩放、line contact 与 Path shrink。',
                en: '`diamond` and `openDiamond` now use flat 2:1 geometry, with new `kite` / `openKite` and `square` / `openSquare` pairs. Solid and open forms use fill and stroke respectively while reusing Core independent length/width scaling, line contact, and path shrink.',
              },
            },
            {
              label: { zh: '保持显式装载边界', en: 'Explicit loading boundary preserved' },
              content: {
                zh: '新能力只从 `/shape` 与 `/arrow` 子入口导出，并加入 owner-local Definition/provider 集合；Standard 根入口不聚合，也不引入全局注册或领域 role、kind、cardinality。',
                en: 'The new capabilities are exported only from `/shape` and `/arrow` and join their owner-local Definition/provider collections. The Standard root does not aggregate them, and no global registration or domain role, kind, or cardinality is introduced.',
              },
            },
          ],
        },
        {
          version: 'alpha.3',
          date: '2026-08-09',
          summary: {
            zh: '合并发布：Graph 历史能力迁出后，Standard 聚焦横向绘图拓展，交付 Surface、按能力装载的 Shape、Arrow、完整 Clip 与 Ribbon providers；排版布局迁入独立 Layout 包族。',
            en: 'Combined release: after the historical Graph capabilities moved out, Standard focuses on horizontal drawing extensions with Surface, capability-scoped Shape, Arrow, complete Clip, and Ribbon providers, while layout composition moves to the independent Layout package family.',
          },
          items: [
            {
              label: { zh: '移除布局公共面', en: 'Layout surface removed' },
              content: {
                zh: 'Standard 根入口不再导出 FlexLayout、GridLayout、OverlayLayout、LayoutItem 或布局 artifact，也不再提供 `/layout` 与布局 `/inspect`。请改用 `@retikz/layout`、`@retikz/layout/compose` 或 `@retikz/layout/inspect`；不保留兼容别名。',
                en: 'The Standard root no longer exports FlexLayout, GridLayout, OverlayLayout, LayoutItem, or layout artifacts, and Standard no longer provides `/layout` or layout `/inspect`. Use `@retikz/layout`, `@retikz/layout/compose`, or `@retikz/layout/inspect`; no compatibility aliases remain.',
              },
            },
            {
              label: { zh: 'Legend 组合边界', en: 'Legend composition boundary' },
              content: {
                zh: 'Legend 继续属于 Standard，但通过 Layout 公共组合入口复用 canonical 排版求解，不再 deep import Standard 内部布局实现。',
                en: 'Legend remains owned by Standard while reusing canonical layout solving through the public Layout composition entry instead of deep-importing layout internals.',
              },
            },
            {
              label: { zh: '任意 child Surface', en: 'Arbitrary-child Surface' },
              content: {
                zh: '`standard.surface` 以单一 JSON-safe composite 包装任意 Core child，并统一处理 padding、背景、边框、圆角、overflow、Scope 与 qualified spatial handles。直接 IR、React、Vanilla、SSR、SVG 与 Canvas 共用同一 Definition 和布局语义。',
                en: '`standard.surface` wraps any Core child in one JSON-safe composite with shared padding, background, border, corner-radius, overflow, Scope, and qualified-spatial-handle semantics. Direct IR, React, Vanilla, SSR, SVG, and Canvas share the same Definition and layout behavior.',
              },
            },
            {
              label: { zh: '按能力发布官方 providers', en: 'Capability-scoped official providers' },
              content: {
                zh: '`@retikz/standard/shape` 提供 cross、sector、star、contour，`/arrow` 提供 diamond、openDiamond，`/clip` 为 circle、ellipse、polygon、path、compound 分别提供一个拥有 spec、shape 与 lowering 的完整 Definition 和静态 provider。它们不从 Standard、React 或 Vanilla 根入口聚合，也不通过副作用注册。',
                en: '`@retikz/standard/shape` provides cross, sector, star, and contour; `/arrow` provides diamond and openDiamond; `/clip` provides one complete Definition and static provider owning spec, shape, and lowering for each of circle, ellipse, polygon, path, and compound. These entries are not aggregated through Standard, React, or Vanilla roots and never register by side effect.',
              },
            },
            {
              label: {
                zh: 'BREAKING：五种完整 Clip Definition 归入 Standard',
                en: 'BREAKING: five complete Clip Definitions move to Standard',
              },
              content: {
                zh: 'Core 默认裁剪只保留完整 `rect` Definition。直接编译 Standard 裁剪只向 `clips` 注入实际 kind 的完整 Definition；provider graph 每个 clip root 直接物化同 kind Definition，不再维护 shape provider 依赖。独立 ClipShape Definition、provider、集合与 `clipShapes` 入口已删除，不保留 alias、自动安装或 fallback；Layout 零尺寸裁剪继续使用 Core 非负尺寸 rect。',
                en: 'Core clipping defaults retain only the complete `rect` Definition. Direct Standard clipping injects complete Definitions for actual kinds through `clips`; each clip root in the provider graph materializes its same-kind Definition directly without a shape-provider dependency. Independent ClipShape Definitions, providers, collections, and the `clipShapes` entry are removed with no aliases, auto-installation, or fallback; zero-sized Layout clipping continues to use Core non-negative rects.',
              },
            },
            {
              label: { zh: 'BREAKING：显式 provider 装配', en: 'BREAKING: explicit provider assembly' },
              content: {
                zh: 'Core 不再默认携带上述可选 definitions。直接编译须从对应 Standard 子入口注入所需 Definition；adapter 与 Tier 2 使用 `CoreProviderContribution` 携带完整依赖闭包。缺失依赖、循环或同 key 冲突在 compile dispatch 前 fail-loud，不提供旧 Core re-export、自动安装或兼容 fallback。',
                en: 'Core no longer includes these optional Definitions by default. Direct compilation injects required Definitions from the corresponding Standard subpath, while adapters and Tier 2 packages carry complete dependency closures through `CoreProviderContribution`. Missing dependencies, cycles, and same-key conflicts fail before compile dispatch, with no legacy Core re-exports, auto-installation, or compatibility fallback.',
              },
            },
            {
              label: { zh: 'BREAKING：Ribbon 迁入 Standard', en: 'BREAKING: Ribbon moves to Standard' },
              content: {
                zh: 'Ribbon 的完整 Path schema、宽度 profile、几何编译与 provider contribution 现由 `@retikz/standard/ribbon` 提供。把 Path 顶层 `ribbon` 改为 `kindOptions`，并通过 `pathKinds` 显式注入 `RibbonPathKindDefinition`；Core Ribbon 导出、`ribbonWidthProfiles` 和自动 fallback 已删除。',
                en: 'The complete Ribbon Path schema, width profiles, geometry compilation, and provider contribution now come from `@retikz/standard/ribbon`. Move the former top-level Path `ribbon` field to `kindOptions` and inject `RibbonPathKindDefinition` explicitly through `pathKinds`; Core Ribbon exports, `ribbonWidthProfiles`, and automatic fallback are removed.',
              },
            },
            {
              label: { zh: '逻辑块与基础单元', en: 'Logic blocks and base units' },
              content: {
                zh: '`GraphFrame` 用任意 JSON-safe child 组合 header 与有序 section，并复用 canonical `FlexLayout` 编译；`Terminal`、`Stage`、`Decision` 与 `Junction` 以独立 discriminator 保存局部逻辑角色。',
                en: '`GraphFrame` composes a header and ordered sections from arbitrary JSON-safe children through the canonical `FlexLayout` compiler. `Terminal`, `Stage`, `Decision`, and `Junction` preserve local logic roles with distinct discriminators.',
              },
            },
            {
              label: { zh: '显式关系与标注', en: 'Explicit relations and callouts' },
              content: {
                zh: '`GraphConnector` 将直线、折线、正交和曲线路由下沉为同 id Core Path；`Callout` 复用 authored target 与 Scope placement。whole target 已闭环，section target 保留稳定输入并在 Core structured subtarget 就绪前明确失败。',
                en: '`GraphConnector` lowers straight, polyline, orthogonal, and curved routes to a same-id Core Path, while `Callout` reuses authored targets and Scope placement. Whole targets are supported; section targets retain stable input and fail explicitly until Core structured subtargets are available.',
              },
            },
            {
              label: { zh: '三路径文档闭环', en: 'Three-path documentation' },
              content: {
                zh: '对应文档与 Process、Class、Data recipe 已迁入 Diagram → Graph，并继续覆盖 React、直接 JSON IR 与 Vanilla。',
                en: 'The docs and Process, Class, and Data recipes have moved to Diagram → Graph while retaining React, direct JSON IR, and Vanilla coverage.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-07-30',
          summary: {
            zh: '新增三种通用布局容器、公共 LayoutItem、领域无关 Legend、typed artifacts、能力 preset 与可选布局检查入口。',
            en: 'Adds three general layout containers, shared LayoutItem vocabulary, a domain-neutral Legend, typed artifacts, capability presets, and optional Layout Inspector entries.',
          },
          items: [
            {
              label: { zh: 'Flex、Grid 与 Overlay', en: 'Flex, Grid, and Overlay' },
              content: {
                zh: '`FlexLayout` 处理 grow、shrink、wrap 与 baseline；`GridLayout` 处理 tracks、span 和非 dense 自动放置；`OverlayLayout` 处理 aligned / positioned 叠放与稳定 paint order。三者都通过 Core proposal / probe / replay 契约求解。',
                en: '`FlexLayout` handles grow, shrink, wrapping, and baselines; `GridLayout` handles tracks, spans, and non-dense auto placement; `OverlayLayout` handles aligned or positioned stacking with stable paint order. All three solve through the Core proposal, probe, and replay contract.',
              },
            },
            {
              label: { zh: 'BREAKING：FlexLayout 间距输入', en: 'BREAKING: FlexLayout spacing input' },
              content: {
                zh: '`FlexLayout` 删除 `columnGap` / `rowGap`，统一使用 `gap`。`gap` 接受数字或 `{ column, row }`；数字在 schema 边界归一化为两个轴相同的 canonical 对象。旧字段需要迁移且不保留兼容别名。',
                en: '`FlexLayout` removes `columnGap` and `rowGap` in favor of one `gap` input. `gap` accepts a number or `{ column, row }`; numbers normalize at the schema boundary to a canonical object with the same value on both axes. Migrate old fields; no compatibility aliases are retained.',
              },
            },
            {
              label: { zh: 'Typed artifact 与装载', en: 'Typed artifacts and loading' },
              content: {
                zh: '每种容器返回 strict JSON artifact，记录 container、items 与 line / track / paint order 结果；Flex 与 Grid 额外以必填 `spacing` 区分固定 gap 和正自由空间分布。布局 Definition 通过 Core `composites` 按需注入。',
                en: 'Each container returns a strict JSON artifact with container, item, and line, track, or paint-order results. Flex and Grid additionally require `spacing` to distinguish fixed gaps from positive free-space distribution. Layout Definitions are injected on demand through Core `composites`.',
              },
            },
            {
              label: { zh: '通用 Legend 呈现', en: 'Generic Legend presentation' },
              content: {
                zh: '`standard.legend` 接收已解析的离散样本或连续 ramp，使用 Core minimum / natural / exact probe 与 replay 求解标题、标签、换行和溢出，并发布按 key 与 authored order 稳定的 strict typed artifact。调用方直接向 Core 注入 `legendDefinition`；嵌套样本依赖仍需显式提供。',
                en: '`standard.legend` accepts resolved discrete samples or a continuous sample and solves titles, labels, wrapping, and overflow through Core minimum, natural, and exact probes plus replay. Hosts inject `legendDefinition` directly into Core, and nested sample dependencies remain explicit.',
              },
            },
            {
              label: { zh: '可选布局检查入口', en: 'Optional Layout Inspector entry' },
              content: {
                zh: '`@retikz/standard/inspect` 显式导出 Flex、Grid、Overlay Inspector、共享选项与选择 helper，并以可选 peer 复用 `@retikz/inspect`。Standard 根入口只保留布局 schema、Definition、solver 与 artifact；辅助内容仍以普通 Core IR 和隔离 Scene 执行，不改变主图。',
                en: '`@retikz/standard/inspect` explicitly exports Flex, Grid, and Overlay Inspectors, shared options, and selection helpers through the optional `@retikz/inspect` peer. The Standard root keeps only layout schemas, Definitions, solvers, and artifacts; auxiliary content still executes as ordinary Core IR and isolated Scenes without changing the primary figure.',
              },
            },
          ],
        },
        {
          version: 'alpha.1',
          date: '2026-07-26',
          summary: {
            zh: '初始化 Standard 包家族，交付 Grid、Axes、Frame 与按需注入 Core 的 Definition。',
            en: 'Initializes the Standard package family with Grid, Axes, Frame, and Definitions injected into Core on demand.',
          },
          items: [
            {
              label: { zh: 'Grid 与 Axes', en: 'Grid and Axes' },
              content: {
                zh: '`standard.grid` 保存 bounds、spacing、主线与边框规则；`standard.axes` 保存数学 y-up extent、轴线、显式刻度文字与轻量网格。两者都确定性 lower 为 Core IR。',
                en: '`standard.grid` stores bounds, spacing, major-line, and border rules; `standard.axes` stores mathematical y-up extents, axis lines, explicit tick labels, and a lightweight grid. Both lower deterministically to Core IR.',
              },
            },
            {
              label: { zh: 'Frame 语义 header', en: 'Semantic Frame headers' },
              content: {
                zh: '`Frame` 以 `padding` 围合 body，并用 Node-like Title / Description、横向或纵向 anchor 链与统一圆角表达分组；只保留作者显式提供的 id，不重排 body Node。',
                en: '`Frame` encloses its body with `padding` and composes Node-like Title / Description parts through horizontal or vertical anchor chains and a uniform corner radius. It retains only explicitly authored ids and does not rearrange body Nodes.',
              },
            },
            {
              label: { zh: 'Root-only 公开入口', en: 'Root-only public entries' },
              content: {
                zh: '三个包只提供根 package entry，通过 named exports 与 `sideEffects: false` 支持按需消费；不维护逐组件 subpath。',
                en: 'All three packages expose only their root package entry, using named exports plus `sideEffects: false` for selective consumption instead of per-component subpaths.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/standard-vanilla',
      version: 'v0.1',
      description: {
        zh: 'Standard 的无框架 authoring：提供呈现 builders、显式 adapters、SSR 接线与全量便利数组。',
        en: 'Framework-free Standard authoring with presentation builders, explicit adapters, SSR wiring, and a convenience array.',
      },
      highlights: [
        {
          label: { zh: 'Matrix 矩阵', en: 'Matrix' },
          content: {
            zh: '新增 Matrix：二维 items、JSON data 与 skeleton 三种输入，按行列共享轨道尺寸，支持独立索引、单格引用、嵌套内容与 React / Vanilla 入口。',
            en: 'Adds Matrix with rectangular items, JSON data and skeleton inputs, shared row/column tracks, independent indices, cell references, nested content, and React/Vanilla APIs.',
          },
        },
        {
          label: { zh: '显式 Vanilla 接线', en: 'Explicit Vanilla wiring' },
          content: {
            zh: '所有 builders 都构造由 Standard schema 约束的输入；`StandardVanillaAdapters` 是浅冻结的当前呈现能力便利数组。',
            en: 'Every builder constructs input governed by Standard schemas. `StandardVanillaAdapters` is the shallow-frozen convenience array for the current presentation capabilities.',
          },
        },
      ],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：新增 /ribbon 子入口、统一顶层工厂输入为 *Options 并适配 Kernel 0.6.0-alpha.3',
            en: 'Enter RC (frozen public API): add /ribbon subpath, unify top-level factory inputs as *Options, and align with Kernel 0.6.0-alpha.3',
          },
          items: [
            {
              label: {
                zh: '新增 @retikz/standard-vanilla/ribbon 子入口（ADR-048）',
                en: 'Add @retikz/standard-vanilla/ribbon subpath (ADR-048)',
              },
              content: {
                zh: '导出 `ribbon(options)`、`RibbonOptions` 与 `ribbonInputEmbedAdapter`，自动收集 `ribbonProvider` 依赖并透传 `id`。',
                en: 'Exports `ribbon(options)`, `RibbonOptions`, and `ribbonInputEmbedAdapter` with automatic `ribbonProvider` collection and `id` mirroring.',
              },
            },
            {
              label: {
                zh: 'BREAKING：18 个顶层工厂输入类型统一改为 *Options 并适配 Kernel 0.6.0-alpha.3',
                en: 'BREAKING: unify 18 top-level factory option types as *Options and align with Kernel 0.6.0-alpha.3',
              },
              content: {
                zh: '将全部 18 个顶层工厂输入类型统一命名为 `*Options`（形参统一为 `options`），适配 Kernel `0.6.0-alpha.3` 与 `@retikz/standard@0.1.0-rc.1`，通过首次 RC 公开面与 JSDoc 核验。',
                en: 'Unifies all 18 top-level factory input types to `*Options` (parameter `options`), aligns with Kernel `0.6.0-alpha.3` and `@retikz/standard@0.1.0-rc.1`, and passes first-RC public API and JSDoc audits.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: 'BREAKING：/shape 改为平铺顶层导出，同步 Legend 可选 key 与纯文本简写并适配 Kernel 0.6.0-alpha.1',
            en: 'BREAKING: flatten /shape top-level exports, add Legend optional key/string shorthand, and align with Kernel 0.6.0-alpha.1',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：`/shape` 工厂函数改为平铺顶层导出并同步 Legend 简写',
                en: 'BREAKING: flatten `/shape` factory exports and align Legend shorthand',
              },
              content: {
                zh: '`@retikz/standard-vanilla/shape` 改为直接平铺导出各形状工厂函数；`InputLegend` 同步支持 `title`/`label` 纯文本字符串简写与可选 `key`；更新 npm README 并适配 Kernel 0.6.0-alpha.1。',
                en: 'Flattens `@retikz/standard-vanilla/shape` factory exports to top-level named exports, adds plain-string `title`/`label` shorthand and optional `key` support to `InputLegend`, updates npm README, and aligns with Kernel 0.6.0-alpha.1.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增 /block 作者入口、移除 Frame/surfaceChild 并对齐 defaultXxx 与导出收敛',
            en: 'Enter Beta: add /block authoring, remove Frame/surfaceChild, and align defaultXxx and exports',
          },
          items: [
            {
              label: {
                zh: '新增 `/block` Vanilla 构造器并同步移除 Frame / surfaceChild',
                en: 'Add `/block` Vanilla builders and remove Frame / surfaceChild',
              },
              content: {
                zh: '新增 `@retikz/standard-vanilla/block` 子入口（含 `block`、各分区、字段及 7 类代码实体构造器与适配器）；同步移除 `frame`、`surfaceChild` 及多余导出，并透传 `defaultCell`/`defaultNode`/`defaultConnection` 与 `paintOnly`/`pointerEvents`。',
                en: 'Adds `@retikz/standard-vanilla/block` builders and adapters (including all 7 code entities); removes `frame`, `surfaceChild`, and unused exports; aligns `defaultCell`/`defaultNode`/`defaultConnection` and `paintOnly`/`pointerEvents`.',
              },
            },
          ],
        },
        {
          version: 'alpha.6',
          date: '2026-10-08',
          summary: {
            zh: 'Matrix 矩阵；集合作者入口',
            en: 'Matrix; Collection authoring APIs',
          },
          items: [
            {
              label: {
                zh: 'Matrix 矩阵',
                en: 'Matrix',
              },
              content: {
                zh: '新增 Matrix：二维 items、JSON data 与 skeleton 三种输入，按行列共享轨道尺寸，支持独立索引、单格引用、嵌套内容与 React / Vanilla 入口。',
                en: 'Adds Matrix with rectangular items, JSON data and skeleton inputs, shared row/column tracks, independent indices, cell references, nested content, and React/Vanilla APIs.',
              },
            },
            {
              label: {
                zh: '集合作者入口',
                en: 'Collection authoring APIs',
              },
              content: {
                zh: '同步 Array / Map 增强及 Matrix、Chain、Stack、Queue、Tree 的作者入口、嵌套内容和依赖装配；List 更名为 Array，形状入口与可选扩展按包职责迁移。',
                en: 'Aligns authoring APIs, nested content, and dependency assembly for Array/Map enhancements and Matrix, Chain, Stack, Queue, and Tree. List becomes Array; shape APIs and optional extensions move to their owning packages.',
              },
            },
          ],
        },
        {
          version: 'alpha.5',
          date: '2026-09-14',
          summary: {
            zh: '同步 Standard 新契约与 Core Source authoring。',
            en: 'Aligns with new Standard contracts and Core Source authoring.',
          },
          items: [
            {
              label: { zh: 'Node.js 22', en: 'Node.js 22' },
              content: {
                zh: '最低 Node.js 版本调整为 22.12.0。',
                en: 'The minimum Node.js version is now 22.12.0.',
              },
            },
          ],
        },
        {
          version: 'alpha.4',
          date: '2026-08-28',
          summary: {
            zh: '随 Standard release group lockstep 升级；新增 Shape 与 Marker 继续通过既有 Vanilla provider 接线按需使用。',
            en: 'Version alignment with the Standard release group; new Shapes and Markers remain available through existing on-demand Vanilla provider wiring.',
          },
          items: [],
        },
        {
          version: 'alpha.3',
          date: '2026-08-09',
          summary: {
            zh: '合并发布：Graph builder 迁出后，Standard Vanilla 交付 Surface authoring、embed adapter，并将布局与检查入口迁入独立 Layout 包族。',
            en: 'Combined release: after the Graph builders moved out, Standard Vanilla ships Surface authoring and its embed adapter while moving layout and inspection entrypoints to the independent Layout package family.',
          },
          items: [
            {
              label: { zh: '迁移入口', en: 'Entry migration' },
              content: {
                zh: '从 `@retikz/layout-vanilla` 导入 `flexLayout()`、`gridLayout()`、`overlayLayout()` 与 `LayoutVanillaAdapters`；检查能力改从其 `/inspect` 入口导入。Standard 不再转发这些标识符。',
                en: 'Import `flexLayout()`, `gridLayout()`, `overlayLayout()`, and `LayoutVanillaAdapters` from `@retikz/layout-vanilla`, with inspection support under its `/inspect` entry. Standard no longer forwards these identifiers.',
              },
            },
            {
              label: { zh: 'Surface Vanilla 闭环', en: 'Surface Vanilla path' },
              content: {
                zh: '`surface()` 与 `embedSurface()` 归一为同一 `standard.surface` IR；`surfaceInputEmbedAdapter` 携带 Surface 及任意 child 所需的完整 provider contribution，并可直接用于 SSR。',
                en: '`surface()` and `embedSurface()` normalize to the same `standard.surface` IR. `surfaceInputEmbedAdapter` carries the complete provider contribution required by Surface and its arbitrary child and can be used directly for SSR.',
              },
            },
            {
              label: { zh: '逻辑组件 builders', en: 'Logic component builders' },
              content: {
                zh: '`graphFrame()`、`terminal()`、`stage()`、`decision()`、`junction()`、`graphConnector()` 与 `callout()` 已迁入 Graph 的 Schema、factory、Definition 与 adapter 目录。',
                en: '`graphFrame()`, `terminal()`, `stage()`, `decision()`, `junction()`, `graphConnector()`, and `callout()` have moved to the Graph schemas, factories, Definitions, and adapter catalog.',
              },
            },
            {
              label: { zh: 'Canonical target identity', en: 'Canonical target identity' },
              content: {
                zh: 'Vanilla adapter 的 embed id 只标识 authoring occurrence，不再派生模型 id；跨组件 target 必须引用作者显式提供的模型 identity，例如 `start/terminal`。',
                en: 'Vanilla adapter embed ids identify authoring occurrences and no longer derive model ids. Cross-component targets must reference explicitly authored model identity, for example `start/terminal`.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-07-30',
          summary: {
            zh: '新增三种布局 builder、`legend()`、对应 adapters 与无 DOM 的嵌套编译 / SSR 接线。',
            en: 'Adds three layout builders, `legend()`, their adapters, and DOM-free nested compilation and SSR wiring.',
          },
          items: [
            {
              label: { zh: '布局 family adapters', en: 'Layout family adapters' },
              content: {
                zh: '`flexLayout()`、`gridLayout()` 与 `overlayLayout()` 生成 canonical Standard IR；三个 adapter 共用稳定 family maker，并按 Flex、Grid、Overlay 顺序贡献 definitions。',
                en: '`flexLayout()`, `gridLayout()`, and `overlayLayout()` produce canonical Standard IR. Their adapters share one stable family maker and contribute definitions in Flex, Grid, Overlay order.',
              },
            },
            {
              label: { zh: 'BREAKING：FlexLayout builder 间距', en: 'BREAKING: FlexLayout builder spacing' },
              content: {
                zh: '`flexLayout()` 的输入改用 `gap`，可传数字或 `{ column, row }`；`columnGap` / `rowGap` 不再接受。',
                en: '`flexLayout()` now accepts `gap` as a number or `{ column, row }`; `columnGap` and `rowGap` are no longer accepted.',
              },
            },
            {
              label: { zh: 'BREAKING：可选检查 helper', en: 'BREAKING: Optional inspection helpers' },
              content: {
                zh: '基础 `flexLayout()`、`gridLayout()` 与 `overlayLayout()` 不再接受第三个检查参数。安装 `@retikz/inspect` 后，从 `@retikz/standard-vanilla/inspect` 使用 `inspectFlexLayout()`、`inspectGridLayout()`、`inspectOverlayLayout()` 与 `createStandardInspectionVanillaDriver()`。',
                en: 'Base `flexLayout()`, `gridLayout()`, and `overlayLayout()` no longer accept a third inspection argument. After installing `@retikz/inspect`, use `inspectFlexLayout()`, `inspectGridLayout()`, `inspectOverlayLayout()`, and `createStandardInspectionVanillaDriver()` from `@retikz/standard-vanilla/inspect`.',
              },
            },
            {
              label: { zh: 'Legend embed', en: 'Legend embed' },
              content: {
                zh: '`legend(id, input)` 与 `LegendVanillaAdapter` 复用 Standard Legend schema、factory、Definition 与 artifact 语义，并加入当前版本完整 adapter 目录。',
                en: '`legend(id, input)` and `LegendVanillaAdapter` reuse the Standard Legend schema, factory, Definition, and artifact semantics and join the current complete adapter catalog.',
              },
            },
          ],
        },
        {
          version: 'alpha.1',
          date: '2026-07-26',
          summary: {
            zh: '新增三个 composite builder、Frame header builders 与部分 / 全量 adapter 接线。',
            en: 'Adds three composite builders, Frame header builders, and partial or full adapter wiring.',
          },
          items: [],
        },
      ],
    },
    {
      pkg: '@retikz/standard-react',
      version: 'v0.1',
      description: {
        zh: 'Standard 的 React authoring：以静态 Tier 2 adapter 提供呈现 composite JSX。',
        en: 'React authoring for Standard presentation composites backed by static Tier 2 adapters.',
      },
      highlights: [
        {
          label: { zh: 'Matrix 矩阵', en: 'Matrix' },
          content: {
            zh: '新增 Matrix：二维 items、JSON data 与 skeleton 三种输入，按行列共享轨道尺寸，支持独立索引、单格引用、嵌套内容与 React / Vanilla 入口。',
            en: 'Adds Matrix with rectangular items, JSON data and skeleton inputs, shared row/column tracks, independent indices, cell references, nested content, and React/Vanilla APIs.',
          },
        },
        {
          label: { zh: '按使用项贡献', en: 'Per-use contribution' },
          content: {
            zh: '组件只在当前 `Layout` 中按实际使用项贡献 definition；导入包不会注册全局状态，非法 child 组合会立即 fail-loud。',
            en: 'Components contribute definitions only for capabilities used by the current `Layout`; importing the package creates no global state, and invalid child composition fails loudly.',
          },
        },
      ],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：新增 /ribbon 子入口、ChainItemProps 更名为 ChainCollectionItem 并适配 Kernel 0.6.0-alpha.3',
            en: 'Enter RC (frozen public API): add /ribbon subpath, rename ChainItemProps to ChainCollectionItem, and align with Kernel 0.6.0-alpha.3',
          },
          items: [
            {
              label: {
                zh: '新增 @retikz/standard-react/ribbon 子入口（ADR-048）',
                en: 'Add @retikz/standard-react/ribbon subpath (ADR-048)',
              },
              content: {
                zh: '导出 `<Ribbon>` 与 `RibbonProps`，自动挂载 `ribbonProvider` 并支持 `itemKey` 与 React 水合事件属性。',
                en: 'Exports `<Ribbon>` and `RibbonProps` with automatic `ribbonProvider` wiring, `itemKey`, and React hydration event props.',
              },
            },
            {
              label: {
                zh: 'BREAKING：ChainItemProps 改为 ChainCollectionItem 并适配 Kernel 0.6.0-alpha.3',
                en: 'BREAKING: rename ChainItemProps to ChainCollectionItem and align with Kernel 0.6.0-alpha.3',
              },
              content: {
                zh: '将 `ChainItemProps` 重命名为 `ChainCollectionItem`，适配 Kernel `0.6.0-alpha.3` 与 `@retikz/standard@0.1.0-rc.1`，通过首次 RC 公开面与 JSDoc 核验。',
                en: 'Renames `ChainItemProps` to `ChainCollectionItem`, aligns with Kernel `0.6.0-alpha.3` and `@retikz/standard@0.1.0-rc.1`, and passes first-RC public API and JSDoc audits.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: '同步 Legend 可选 itemKey/纯文本 children、复用上提 Tier 2 协议类型并适配 Kernel 0.6.0-alpha.1',
            en: 'Support optional Legend itemKey/text children, adopt hoisted Tier 2 protocol types, and align with Kernel 0.6.0-alpha.1',
          },
          items: [
            {
              label: {
                zh: '同步 Legend 可选 itemKey 与纯文本 children 并复用上提协议类型',
                en: 'Support optional Legend itemKey/text children and reuse hoisted protocol types',
              },
              content: {
                zh: '`LegendItem` / `LegendTick` 的 `itemKey` 改为可选，`LegendTitle` / `LegendItem` / `LegendTick` 支持纯文本 children；改为复用 `@retikz/react` 上提的 Tier 2 可嵌入组件协议类型，并同步更新 npm README 与 Kernel 0.6.0-alpha.1 依赖。',
                en: 'Makes `itemKey` optional on `LegendItem`/`LegendTick`, allows plain-text children on `LegendTitle`/`LegendItem`/`LegendTick`, reuses hoisted Tier 2 embeddable protocol types from `@retikz/react`, and aligns npm README and Kernel 0.6.0-alpha.1 dependencies.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增 /block React 组件、移除 Frame 并对齐 itemKey、defaultXxx 与导出收敛',
            en: 'Enter Beta: add /block React components, remove Frame, and align itemKey, defaultXxx, and exports',
          },
          items: [
            {
              label: {
                zh: '新增 `/block` React 组件并同步移除 Frame 与冗余导出',
                en: 'Add `/block` React components and remove Frame and unused exports',
              },
              content: {
                zh: '新增 `@retikz/standard-react/block` 子入口（含 `Block`、分区/字段与 7 类代码卡片组件）；同步移除 `Frame`、收敛公开导出并统一 `itemKey`、`defaultCell`/`defaultNode`/`defaultConnection` 与 `paintOnly`/`pointerEvents` 透传。',
                en: 'Adds `@retikz/standard-react/block` components (including all 7 code entity cards); removes `Frame`, trims exports, and aligns `itemKey`, `defaultCell`/`defaultNode`/`defaultConnection`, and `paintOnly`/`pointerEvents`.',
              },
            },
          ],
        },
        {
          version: 'alpha.6',
          date: '2026-10-08',
          summary: {
            zh: 'Matrix 矩阵；集合作者入口',
            en: 'Matrix; Collection authoring APIs',
          },
          items: [
            {
              label: {
                zh: 'Matrix 矩阵',
                en: 'Matrix',
              },
              content: {
                zh: '新增 Matrix：二维 items、JSON data 与 skeleton 三种输入，按行列共享轨道尺寸，支持独立索引、单格引用、嵌套内容与 React / Vanilla 入口。',
                en: 'Adds Matrix with rectangular items, JSON data and skeleton inputs, shared row/column tracks, independent indices, cell references, nested content, and React/Vanilla APIs.',
              },
            },
            {
              label: {
                zh: '集合作者入口',
                en: 'Collection authoring APIs',
              },
              content: {
                zh: '同步 Array / Map 增强及 Matrix、Chain、Stack、Queue、Tree 的作者入口、嵌套内容和依赖装配；List 更名为 Array，形状入口与可选扩展按包职责迁移。',
                en: 'Aligns authoring APIs, nested content, and dependency assembly for Array/Map enhancements and Matrix, Chain, Stack, Queue, and Tree. List becomes Array; shape APIs and optional extensions move to their owning packages.',
              },
            },
          ],
        },
        {
          version: 'alpha.5',
          date: '2026-09-14',
          summary: {
            zh: '同步 Standard 新契约与 Core Source authoring。',
            en: 'Aligns with new Standard contracts and Core Source authoring.',
          },
          items: [
            {
              label: { zh: 'Node.js 22', en: 'Node.js 22' },
              content: {
                zh: '最低 Node.js 版本调整为 22.12.0。',
                en: 'The minimum Node.js version is now 22.12.0.',
              },
            },
          ],
        },
        {
          version: 'alpha.4',
          date: '2026-08-28',
          summary: {
            zh: '随 Standard release group lockstep 升级；新增 Shape 与 Marker 继续通过既有 React provider 接线按需使用。',
            en: 'Version alignment with the Standard release group; new Shapes and Markers remain available through existing on-demand React provider wiring.',
          },
          items: [],
        },
        {
          version: 'alpha.3',
          date: '2026-08-09',
          summary: {
            zh: '合并发布：Graph JSX 入口迁出后，Standard React 交付任意 child `<Surface>`，并将布局与可选 Inspector JSX 迁入独立 Layout 包族。',
            en: 'Combined release: after the Graph JSX entries moved out, Standard React ships arbitrary-child `<Surface>` while moving layout and optional Inspector JSX to the independent Layout package family.',
          },
          items: [
            {
              label: { zh: '迁移入口', en: 'Entry migration' },
              content: {
                zh: '从 `@retikz/layout-react` 导入 FlexLayout、GridLayout、OverlayLayout 与 LayoutItem；从其 `/inspect` 入口导入 `LayoutInspectLayout`、`LayoutInspectScope` 与 `InspectXxxLayout`。',
                en: 'Import FlexLayout, GridLayout, OverlayLayout, and LayoutItem from `@retikz/layout-react`, and use its `/inspect` entry for `LayoutInspectLayout`, `LayoutInspectScope`, and `InspectXxxLayout`.',
              },
            },
            {
              label: { zh: 'Surface React 闭环', en: 'Surface React path' },
              content: {
                zh: '`<Surface>` 接受一个任意 drawable child，将 appearance、padding、overflow 与完整 Scope props 归一为 `standard.surface`，并与直接 IR、Vanilla 和 SSR 共用同一 provider contribution。',
                en: '`<Surface>` accepts one arbitrary drawable child, normalizes appearance, padding, overflow, and complete Scope props into `standard.surface`, and shares one provider contribution with direct IR, Vanilla, and SSR.',
              },
            },
            {
              label: { zh: '逻辑组件 JSX', en: 'Logic component JSX' },
              content: {
                zh: '`Terminal`、`Stage`、`Decision`、`Junction`、`GraphConnector` 与 `Callout` 现归一为 canonical Graph / Core IR，并只在当前 Layout 局部贡献所需 Definition。',
                en: '`Terminal`, `Stage`, `Decision`, `Junction`, `GraphConnector`, and `Callout` now normalize into canonical Graph or Core IR and contribute only the Definitions used by the current Layout.',
              },
            },
            {
              label: { zh: 'Headless block markers', en: 'Headless block markers' },
              content: {
                zh: '`GraphFrameHeader` 与 `GraphFrameSection` 只负责 JSX authoring 的 header / section 边界和顺序；marker 不进入持久化 IR、Scene 或独立 composite registry。',
                en: '`GraphFrameHeader` and `GraphFrameSection` only express header and section boundaries and order during JSX authoring; markers do not enter persisted IR, Scene, or a separate composite registry.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-07-30',
          summary: {
            zh: '新增 Legend 与 FlexLayout、GridLayout、OverlayLayout 三种通用布局容器。LayoutItem 只能作为这些布局容器的直属语义 child。',
            en: 'Adds Legend and three general layout containers: FlexLayout, GridLayout, and OverlayLayout. LayoutItem is the containers’ direct semantic child.',
          },
          items: [
            {
              label: { zh: '嵌套布局 authoring', en: 'Nested layout authoring' },
              content: {
                zh: '`LayoutItem` 用 `itemKey` 保存容器内 identity，可接一个 React drawable child 或显式 `ir`；三种布局任意嵌套时仍只贡献一组有序 definitions。',
                en: '`LayoutItem` stores container-local identity through `itemKey` and accepts either one React drawable child or explicit `ir`. Arbitrary nesting among the three layouts still contributes one ordered definition set.',
              },
            },
            {
              label: { zh: 'BREAKING：FlexLayout gap 属性', en: 'BREAKING: FlexLayout gap prop' },
              content: {
                zh: '`<FlexLayout>` 删除 `columnGap` / `rowGap` props，改用 `gap`；数字设置两个物理轴，对象可分别设置 `column` 与 `row`。',
                en: '`<FlexLayout>` removes the `columnGap` and `rowGap` props in favor of `gap`; a number sets both physical axes, while an object sets `column` and `row` independently.',
              },
            },
            {
              label: { zh: 'BREAKING：可选检查组件', en: 'BREAKING: Optional inspection components' },
              content: {
                zh: '基础 `FlexLayout`、`GridLayout` 与 `OverlayLayout` 不再提供 `inspect` prop。安装 `@retikz/inspect` 后，从 `@retikz/standard-react/inspect` 使用 `StandardInspectLayout`、`StandardInspectScope` 与 `InspectFlexLayout`、`InspectGridLayout`、`InspectOverlayLayout`。',
                en: 'Base `FlexLayout`, `GridLayout`, and `OverlayLayout` no longer expose an `inspect` prop. After installing `@retikz/inspect`, use `StandardInspectLayout`, `StandardInspectScope`, `InspectFlexLayout`, `InspectGridLayout`, and `InspectOverlayLayout` from `@retikz/standard-react/inspect`.',
              },
            },
            {
              label: { zh: 'Legend 无头组合 API', en: 'Headless Legend composition API' },
              content: {
                zh: 'BREAKING：`<Legend kind>` 改用 `LegendTitle`、`LegendItem`、`LegendRamp` 与 `LegendTick` 组合可绘制 JSX slot；旧 React `content` / `title` props 已移除。Vanilla 与持久化 `InputLegendConfig` 保持 JSON-safe plain data，静态 Tier 2 adapter 仍在当前 Layout 局部贡献 `legendDefinition`。',
                en: 'BREAKING: `<Legend kind>` now composes drawable JSX slots through `LegendTitle`, `LegendItem`, `LegendRamp`, and `LegendTick`; the old React `content` and `title` props are removed. Vanilla and persisted `InputLegendConfig` remain JSON-safe plain data, while the static Tier 2 adapter still contributes `legendDefinition` locally to the current Layout.',
              },
            },
          ],
        },
        {
          version: 'alpha.1',
          date: '2026-07-26',
          summary: {
            zh: '新增 Grid、Axes、Frame JSX；原 `@retikz/react` Grid 迁移到本包并改用结构化 Standard 输入。',
            en: 'Adds Grid, Axes, and Frame JSX; the former `@retikz/react` Grid moves here with structured Standard input.',
          },
          items: [
            {
              label: { zh: 'BREAKING：Grid 所有权迁移', en: 'BREAKING: Grid ownership moved' },
              content: {
                zh: '`Grid` 改从 `@retikz/standard-react` 导入；`corner1/corner2` 改为 `bounds.min/max`，`step/xStep/yStep` 改为 `spacing`，前缀样式改为 `lines.style`、`major.style` 与 `border.style`。',
                en: 'Import `Grid` from `@retikz/standard-react`; replace `corner1/corner2` with `bounds.min/max`, `step/xStep/yStep` with `spacing`, and prefixed style props with `lines.style`, `major.style`, and `border.style`.',
              },
            },
          ],
        },
      ],
    },
  ],
};
