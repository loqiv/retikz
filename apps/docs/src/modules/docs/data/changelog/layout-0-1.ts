import type { Release } from '../types';

export const layoutV01: Release = {
  minor: 'v0.1',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/layout',
      version: 'v0.1',
      description: {
        zh: '领域无关的排版布局库：提供 Flex、Grid、Overlay、Track 的 JSON-safe schema、确定性求解、类型化产物。',
        en: 'Domain-neutral layout composition with JSON-safe Flex, Grid, Overlay, and Track schemas, deterministic solving, typed artifacts.',
      },
      highlights: [
        {
          label: { zh: 'BREAKING：分组求解与逐项放置投影', en: 'BREAKING: group solvers and placement projections' },
          content: {
            zh: '使用 calculateFlexLayout、calculateGridLayout 直接进行数值分配。通过 layoutItemPlacementsKey 读取逐项槽位、实际占位和平移。独立容器改用对应 IR，选中后用 placeChild 放置。移除 compileFlexLayout、compileGridLayout、compileOverlayLayout、compileTrackLayout、LayoutProbeChild、MeasuredLayoutChild、PlacedLayoutChild、requireLayoutProbe、measureLayoutChild、placeLayoutChild 和 replayLayoutChildren；Flex 先查自然值，再按需查询最低值。',
            en: 'Use calculateFlexLayout and calculateGridLayout for numeric grouping. Read slots, allocations and translations via layoutItemPlacementsKey. Use container IR for standalone layouts and place the selected results with placeChild. Removed compileFlexLayout, compileGridLayout, compileOverlayLayout, compileTrackLayout, LayoutProbeChild, MeasuredLayoutChild, PlacedLayoutChild, requireLayoutProbe, measureLayoutChild, placeLayoutChild and replayLayoutChildren. Flex queries natural size before any necessary minimum.',
          },
        },
        {
          label: {
            zh: 'BREAKING：收窄轨道布局入口',
            en: 'BREAKING: simplified track layout API',
          },
          content: {
            zh: '移除独立的 `TrackFlow` 主轴查询、定位、平移与相关类型。使用 `TrackLayout` 排列子项并从其产物读取槽位。',
            en: 'Removes standalone `TrackFlow` measurement, placement, translation and related types. Use `TrackLayout` to lay out children and inspect its slot artifacts.',
          },
        },
        {
          label: {
            zh: '新增 TrackLayout 多槽轨道布局并统一共享轨道契约',
            en: 'Add TrackLayout multi-slot track flow container and shared track contracts',
          },
          content: {
            zh: '新增 `TrackLayout`（`layout.trackLayout`）与 `TrackFlow` 纯几何求解，支持跨多槽条目同步轨道宽、整条折列/折行与 `uniform` / `per-line` 轨道作用域；将原 `GridTrack*` 与 `GRID_LAYOUT_MAX_TRACKS_PER_AXIS` 提升为 `LayoutTrack*` 与 `LAYOUT_MAX_TRACKS_PER_AXIS`，并移除旧 `paired-flow` 导出。',
            en: 'Adds `TrackLayout` (`layout.trackLayout`) and pure `TrackFlow` geometry solving with synchronized multi-slot track widths, atomic item wrapping, and `uniform` / `per-line` track scopes. Promotes `GridTrack*` and `GRID_LAYOUT_MAX_TRACKS_PER_AXIS` to `LayoutTrack*` and `LAYOUT_MAX_TRACKS_PER_AXIS`, and removes legacy `paired-flow` exports.',
          },
        },
        {
          label: {
            zh: 'BREAKING：布局几何类型直接从 Math 导入',
            en: 'BREAKING: import layout geometry types from Math',
          },
          content: {
            zh: '移除 `@retikz/layout` 的 `LayoutRect` 和 `LayoutInsets`。请改从 `@retikz/math` 导入 `BoundsRect` 和 `BoundsInsets`。不再额外添加只读修饰，布局结果和运行时冻结行为不变。',
            en: '`@retikz/layout` no longer exports `LayoutRect` or `LayoutInsets`. Import `BoundsRect` and `BoundsInsets` from `@retikz/math` instead. Layout no longer adds a readonly wrapper. Layout results and runtime freezing are unchanged.',
          },
        },
        {
          label: {
            zh: 'BREAKING：拆分基础对齐与基线对齐',
            en: 'BREAKING: split basic and baseline alignment',
          },
          content: {
            zh: '移除 LayoutEdgeAlignment 与 LayoutEdgeAlignmentSchema，改由 LayoutAlignment 与 LayoutAlignmentSchema 仅承载 start、center、end、stretch 四个基础值；原含基线的引用（包括 FirstBaseline、LastBaseline 常量与校验）请迁移至 LayoutAlignmentWithBaseline 与 LayoutAlignmentWithBaselineSchema。IR 对齐字符串、字段默认值与排版结果不变。',
            en: 'Removes LayoutEdgeAlignment and LayoutEdgeAlignmentSchema; LayoutAlignment and LayoutAlignmentSchema now cover only the four basic values (start, center, end, and stretch). Migrate baseline references (including FirstBaseline, LastBaseline, and baseline validation) to LayoutAlignmentWithBaseline and LayoutAlignmentWithBaselineSchema. IR alignment strings, defaults, and layout results are unchanged.',
          },
        },
        {
          label: { zh: '按实例绘制排版辅助框', en: 'Per-container layout guides' },
          content: {
            zh: 'Flex、Grid、Overlay 支持 guides。默认投影读取已求解的几何，不参与布局或命中；不引用时可由生产构建裁剪。',
            en: 'Flex, Grid, and Overlay accept guides. The optional default projection draws resolved geometry without affecting layout or hit testing and can be tree-shaken when unused.',
          },
        },
        {
          label: { zh: 'BREAKING：移除旧检查子入口', en: 'BREAKING: removed legacy inspection entries' },
          content: {
            zh: '删除 Layout、Layout React 与 Layout Vanilla 的 /inspect 子入口。局部布局产物不提供到 Scene 的可靠空间映射，因此不再绘制旧布局检查层；普通布局与产物保持不变。',
            en: 'Removes /inspect entries from Layout, Layout React, and Layout Vanilla. Local layout artifacts do not provide a reliable mapping to Scene coordinates, so the old layout inspection overlays are removed. Ordinary layout and artifacts are unchanged.',
          },
        },
        {
          label: { zh: '按需布局测量', en: 'On-demand layout measurement' },
          content: {
            zh: 'Flex、Grid、Overlay 按实际依赖查询尺寸，跳过无关贡献，并复用同次编译的嵌套查询结果；最终几何、对齐和产物保持原有语义。',
            en: 'Flex, Grid, and Overlay query dimensions according to actual dependencies, skip irrelevant contributions, and reuse nested queries within a compilation while preserving final geometry, alignment, and artifacts.',
          },
        },
        {
          label: { zh: '独立能力边界', en: 'Independent capability boundary' },
          content: {
            zh: 'Layout 只拥有容器排版、约束求解、placement 与 artifact；Core 继续拥有 提案、子布局查询、放置 和 Scene，算法布局仍在本包边界之外。',
            en: 'Layout owns container arrangement, constraint solving, placement and artifacts. Core retains proposal, child layout, placement, and Scene contracts, while algorithmic graph layout remains out of scope.',
          },
        },
        {
          label: { zh: '公共组合入口', en: 'Public composition entry' },
          content: {
            zh: '`@retikz/layout/compose` 让 Standard、Graph 与其它 Tier 2 owner 复用 canonical compiler 和稳定布局原子，不需要 deep import 或复制 solver。',
            en: '`@retikz/layout/compose` lets Standard, Graph, and other Tier 2 owners reuse canonical compilers and stable layout atoms without deep imports or copied solvers.',
          },
        },
      ],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：将 GridOverlap 统一为 GridOverlapPolicy，适配 Kernel 0.6.0-alpha.3 全局主题与类系统',
            en: 'Enter RC (frozen public API): rename GridOverlap to GridOverlapPolicy and align with Kernel 0.6.0-alpha.3 Theme/Classes',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：GridOverlap 重命名为 GridOverlapPolicy',
                en: 'BREAKING: rename GridOverlap to GridOverlapPolicy',
              },
              content: {
                zh: '统一策略命名，将 `GridOverlap` 常量与类型重命名为 `GridOverlapPolicy`，并完成首次 RC 公开面与 JSDoc 核验。',
                en: 'Unifies policy naming by renaming `GridOverlap` to `GridOverlapPolicy` and passes first-RC public API and JSDoc audits.',
              },
            },
            {
              label: {
                zh: '适配 Kernel 0.6 全局 Theme/Tokens、ScopeResetSchema 与 CanonicalTheme.classes',
                en: 'Align with Kernel 0.6 global Theme/Tokens, ScopeResetSchema, and CanonicalTheme.classes',
              },
              content: {
                zh: '同步适配 Kernel `0.6.0-alpha.3` 的全局主题 Token、具名类表与作用域重置契约。',
                en: 'Aligns with Kernel `0.6.0-alpha.3` global theme tokens, named class tables, and scope reset contracts.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: '适配 Kernel 0.6.0-alpha.1，补齐 Grid 重叠诊断上下文并随包提供布局 Skill',
            en: 'Align with Kernel 0.6.0-alpha.1, add Grid overlap diagnostic context, and bundle layout Skill',
          },
          items: [
            {
              label: {
                zh: '适配 Kernel 0.6 并增强 Grid 诊断与随包 Skill',
                en: 'Align with Kernel 0.6, enhance Grid diagnostics, and bundle Skill',
              },
              content: {
                zh: '适配 Kernel 0.6.0-alpha.1 契约变更（含 `CompositeLayoutContext.measureTextBlock` 与 `shape.params`），补齐 Grid 跨轨重叠诊断上下文，并随包提供 `retikz-layout` 布局 Skill、参考指南与更新后的 npm README。',
                en: 'Aligns with Kernel 0.6.0-alpha.1 contracts (`CompositeLayoutContext.measureTextBlock`, `shape.params`), adds Grid overlap diagnostic context, and bundles the `retikz-layout` Skill, reference guides, and updated npm README.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增 TrackLayout 与实例 guides、三阶段布局求解器与公开面收敛，适配 Kernel 0.5.0',
            en: 'Enter Beta: add TrackLayout and guides, 3-stage solvers, export tightening, and Kernel 0.5.0 alignment',
          },
          items: [
            {
              label: {
                zh: '新增 TrackLayout、实例 guides 与 Overlay self 支点',
                en: 'Add TrackLayout, per-instance guides, and Overlay self point',
              },
              content: {
                zh: '新增多槽轨道流容器 `TrackLayout`（提升共享 `LayoutTrack*` 契约并移除旧 `PairedFlow` / 独立 `TrackFlow`），新增按容器/子树开启的 `layoutGuides` / `createLayoutGuides`，并将 `OverlayLayout` 坐标定位支点由 `anchor` 升级为 `LayoutSelfPoint`（`self`）。',
                en: 'Adds multi-slot `TrackLayout` (promoting shared `LayoutTrack*` contracts and removing `PairedFlow`/`TrackFlow`), adds opt-in `layoutGuides`/`createLayoutGuides`, and upgrades Overlay positioned pivots from `anchor` to `LayoutSelfPoint` (`self`).',
              },
            },
            {
              label: {
                zh: 'BREAKING：三阶段布局求解、组合入口并根与公开类型收敛',
                en: 'BREAKING: 3-stage layout solvers, root-merged composition, and API tightening',
              },
              content: {
                zh: '适配 Kernel 三阶段 Composite 并开放 `calculateFlexLayout`、`calculateGridLayout` 与 `layoutItemPlacementsKey`；组合原语并入包根入口并移除 `/inspect`、`LayoutRect`/`LayoutInsets`（改用 Math `BoundsRect`/`BoundsInsets`）与旧 `compile*Layout`；拆分 `LayoutAlignment` 与 `LayoutAlignmentWithBaseline`；按依赖裁剪嵌套布局测量并收敛内部导出。',
                en: 'Adopts Kernel 3-stage composites with `calculateFlexLayout`, `calculateGridLayout`, and `layoutItemPlacementsKey`; merges composition primitives into the root entry; removes `/inspect`, `LayoutRect`/`LayoutInsets` (use Math `BoundsRect`/`BoundsInsets`), and legacy `compile*Layout`; splits `LayoutAlignment` from `LayoutAlignmentWithBaseline`; prunes nested measurements and trims internal exports.',
              },
            },
          ],
        },
        {
          version: 'alpha.3',
          date: '2026-10-08',
          summary: {
            zh: '发布组同步',
            en: 'Release-group alignment',
          },
          items: [
            {
              label: {
                zh: '发布组同步',
                en: 'Release-group alignment',
              },
              content: {
                zh: '随所属发布组同步发布，更新内部依赖及共享契约消费。',
                en: 'Released with its release group, aligning internal dependencies and shared contract consumption.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-09-14',
          summary: {
            zh: '统一稀疏 Source 与领域解析，支持省略 LayoutItem key。',
            en: 'Unifies sparse Source and domain resolution and allows omitted LayoutItem keys.',
          },
          items: [
            {
              label: { zh: 'BREAKING：稀疏 Source', en: 'BREAKING: sparse Source' },
              content: {
                zh: '默认值在领域 resolve 中补全；factory、React 与 Vanilla 保留作者省略字段。LayoutItem key 可省略，有效 key 按容器内 Source 顺序确定且不写回 Source；显式重复 key 仍报错。',
                en: 'Defaults are completed during domain resolution; factories, React, and Vanilla preserve omitted author fields. LayoutItem keys may be omitted: effective keys follow container Source order without being written back. Duplicate explicit keys still fail.',
              },
            },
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
          version: 'alpha.1',
          date: '2026-08-28',
          summary: {
            zh: '从 Standard 迁入已验证的三类排版布局，切换为 `layout.*` identity，并建立根入口、`/compose` 与可选 `/inspect`。',
            en: 'Moves the three validated layout containers from Standard, adopts `layout.*` identities, and establishes root, `/compose`, and optional `/inspect` entries.',
          },
          items: [
            {
              label: { zh: 'BREAKING：包与命名空间迁移', en: 'BREAKING: package and namespace move' },
              content: {
                zh: 'FlexLayout、GridLayout、OverlayLayout、LayoutItem、artifact 与 Inspector 现由 `@retikz/layout` 提供，canonical identity 改为 `layout.flexLayout`、`layout.gridLayout`、`layout.overlayLayout`。Standard 不保留转发、别名或旧 namespace。',
                en: 'FlexLayout, GridLayout, OverlayLayout, LayoutItem, artifacts, and Inspectors now come from `@retikz/layout`. Canonical identities are `layout.flexLayout`, `layout.gridLayout`, and `layout.overlayLayout`; Standard keeps no re-exports, aliases, or old namespace.',
              },
            },
            {
              label: { zh: '行为等价迁移', en: 'Behavior-preserving migration' },
              content: {
                zh: '输入字段、默认值、求解、overflow / clip、typed artifact、Core Definition 注入与 renderer 输出保持既有契约；只调整 owner、依赖与公开入口。',
                en: 'Inputs, defaults, solving, overflow and clipping, typed artifacts, Core Definition injection, and renderer output retain their existing contracts; only ownership, dependencies, and public entries change.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/layout-vanilla',
      version: 'v0.1',
      description: {
        zh: 'Layout 的无框架 authoring：提供 Flex、Grid、Overlay、Track 四类 builder 与显式 adapter。',
        en: 'Framework-free Layout authoring with Flex, Grid, Overlay, and Track builders and explicit adapters.',
      },
      highlights: [],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：适配 Kernel 0.6.0-alpha.3 并完成 RC 公开面与 JSDoc 核验',
            en: 'Enter RC (frozen public API): align with Kernel 0.6.0-alpha.3 and pass RC public-API & JSDoc audits',
          },
          items: [
            {
              label: {
                zh: '随 Layout 组进入 RC 并适配 Kernel 0.6.0-alpha.3',
                en: 'Enter RC with Layout group and align with Kernel 0.6.0-alpha.3',
              },
              content: {
                zh: '同步适配 `@retikz/layout@0.1.0-rc.1` 与 Kernel `0.6.0-alpha.3`，完成首次 RC 公开面与 JSDoc 核验。',
                en: 'Aligns with `@retikz/layout@0.1.0-rc.1` and Kernel `0.6.0-alpha.3` and passes first-RC public API and JSDoc audits.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: 'BREAKING：重构 layout-vanilla 并省略子项固定 kind，适配 Kernel 0.6.0-alpha.1',
            en: 'BREAKING: restructure layout-vanilla to omit fixed item kind and align with Kernel 0.6.0-alpha.1',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：省略各容器子项固定 kind 并同步适配器结构',
                en: 'BREAKING: omit fixed item kind on container items and restructure adapters',
              },
              content: {
                zh: '重构 `@retikz/layout-vanilla` 源码与输入类型，各容器专用子项构造输入不再要求冗余固定 `kind` 字段；同步更新 npm README 与 Kernel 0.6 依赖适配。',
                en: 'Restructures `@retikz/layout-vanilla` inputs so container-specific item builders no longer require a redundant fixed `kind` field, and aligns npm README and Kernel 0.6 dependencies.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增 trackLayout、支持 guides 与 Overlay self 支点并移除 /inspect',
            en: 'Enter Beta: add trackLayout, support guides and Overlay self point, and remove /inspect',
          },
          items: [
            {
              label: {
                zh: '新增 trackLayout 与 guides / Overlay self 透传',
                en: 'Add trackLayout and forward guides / Overlay self',
              },
              content: {
                zh: '新增 `trackLayout` 与 `trackLayoutInputEmbedAdapter`；支持 `guides` 实例/子树配置、`OverlayLayout` `placement.self` 与 `paintOnly`/`pointerEvents`；移除 `/inspect` 子入口并修复 Track 显式 `item.key` 透传。',
                en: 'Adds `trackLayout` and `trackLayoutInputEmbedAdapter`; supports `guides`, Overlay `placement.self`, and `paintOnly`/`pointerEvents`; removes `/inspect` subpath and preserves explicit Track `item.key`.',
              },
            },
          ],
        },
        {
          version: 'alpha.3',
          date: '2026-10-08',
          summary: {
            zh: '发布组同步',
            en: 'Release-group alignment',
          },
          items: [
            {
              label: {
                zh: '发布组同步',
                en: 'Release-group alignment',
              },
              content: {
                zh: '随所属发布组同步发布，更新内部依赖及共享契约消费。',
                en: 'Released with its release group, aligning internal dependencies and shared contract consumption.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-09-14',
          summary: {
            zh: '统一稀疏 Source 与领域解析，支持省略 LayoutItem key。',
            en: 'Unifies sparse Source and domain resolution and allows omitted LayoutItem keys.',
          },
          items: [
            {
              label: { zh: 'BREAKING：稀疏 Source', en: 'BREAKING: sparse Source' },
              content: {
                zh: '默认值在领域 resolve 中补全；factory、React 与 Vanilla 保留作者省略字段。LayoutItem key 可省略，有效 key 按容器内 Source 顺序确定且不写回 Source；显式重复 key 仍报错。',
                en: 'Defaults are completed during domain resolution; factories, React, and Vanilla preserve omitted author fields. LayoutItem keys may be omitted: effective keys follow container Source order without being written back. Duplicate explicit keys still fail.',
              },
            },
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
          version: 'alpha.1',
          date: '2026-08-28',
          items: [
            {
              label: { zh: 'Vanilla 接线', en: 'Vanilla wiring' },
              content: {
                zh: '`flexLayout()`、`gridLayout()`、`overlayLayout()` 与 `LayoutVanillaAdapters` 生成 canonical Layout IR；检查能力从 `@retikz/layout-vanilla/inspect` 按需加载。',
                en: '`flexLayout()`, `gridLayout()`, `overlayLayout()`, and `LayoutVanillaAdapters` produce canonical Layout IR. Inspection support loads on demand from `@retikz/layout-vanilla/inspect`.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/layout-react',
      version: 'v0.1',
      description: {
        zh: 'Layout 的 React authoring：提供 FlexLayout、GridLayout、OverlayLayout、TrackLayout 及专属子项。',
        en: 'React authoring for Layout with FlexLayout, GridLayout, OverlayLayout, TrackLayout, and dedicated item components.',
      },
      highlights: [
        {
          label: { zh: 'BREAKING：专属布局子项', en: 'BREAKING: dedicated layout items' },
          content: {
            zh: 'React 移除 LayoutItem / LayoutItemProps，改用 FlexLayoutItem、GridLayoutItem、OverlayLayoutItem 及对应 Props。将 LayoutItem kind="flex|grid|overlay" 替换为匹配组件并移除 kind；必须放在对应布局或 Inspect 容器下。Vanilla 与 JSON IR 继续保留 kind，布局求解、itemKey 和子内容语义不变。',
            en: 'React removes LayoutItem / LayoutItemProps in favor of FlexLayoutItem, GridLayoutItem, OverlayLayoutItem, and their Props. Replace LayoutItem kind="flex|grid|overlay" with the matching component and omit kind; place it under the corresponding layout or Inspect container. Vanilla and JSON IR keep kind, with solving, itemKey, and child-content semantics unchanged.',
          },
        },
      ],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：适配 Kernel 0.6.0-alpha.3 并完成 RC 公开面与 JSDoc 核验',
            en: 'Enter RC (frozen public API): align with Kernel 0.6.0-alpha.3 and pass RC public-API & JSDoc audits',
          },
          items: [
            {
              label: {
                zh: '随 Layout 组进入 RC 并适配 Kernel 0.6.0-alpha.3',
                en: 'Enter RC with Layout group and align with Kernel 0.6.0-alpha.3',
              },
              content: {
                zh: '同步适配 `@retikz/layout@0.1.0-rc.1` 与 Kernel `0.6.0-alpha.3`，完成首次 RC 公开面与 JSDoc 核验。',
                en: 'Aligns with `@retikz/layout@0.1.0-rc.1` and Kernel `0.6.0-alpha.3` and passes first-RC public API and JSDoc audits.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: '复用 @retikz/react Tier 2 可嵌入组件协议类型，适配 Kernel 0.6.0-alpha.1',
            en: 'Adopt hoisted Tier 2 embeddable types from @retikz/react and align with Kernel 0.6.0-alpha.1',
          },
          items: [
            {
              label: {
                zh: '复用上提的 Tier 2 可嵌入组件协议并重组目录结构',
                en: 'Reuse hoisted Tier 2 embeddable protocol types and reorganize internals',
              },
              content: {
                zh: '改为直接复用 `@retikz/react` 上提的 Tier 2 可嵌入组件协议类型，重组源码目录、清理内部冗余并同步更新 npm README。',
                en: 'Reuses hoisted Tier 2 embeddable component protocol types from `@retikz/react`, reorganizes internal source layout, and updates the npm README.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增 TrackLayout 组件族、支持 guides 与 Overlay self 支点并移除 /inspect',
            en: 'Enter Beta: add TrackLayout components, support guides and Overlay self, and remove /inspect',
          },
          items: [
            {
              label: {
                zh: '新增 TrackLayout / TrackLayoutItem / TrackLayoutSlot 与 guides 透传',
                en: 'Add TrackLayout / TrackLayoutItem / TrackLayoutSlot and guides forwarding',
              },
              content: {
                zh: '新增 `TrackLayout`、`TrackLayoutItem`、`TrackLayoutSlot` 组件；容器统一支持 `guides` 与 `itemKey` 映射；同步 `OverlayLayoutItem` `placement.self` 并移除 `/inspect` 子入口。',
                en: 'Adds `TrackLayout`, `TrackLayoutItem`, and `TrackLayoutSlot`; supports `guides` and `itemKey` mapping across containers; aligns `OverlayLayoutItem` `placement.self` and removes `/inspect`.',
              },
            },
          ],
        },
        {
          version: 'alpha.3',
          date: '2026-10-08',
          summary: {
            zh: 'BREAKING：专属布局子项',
            en: 'BREAKING: dedicated layout items',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：专属布局子项',
                en: 'BREAKING: dedicated layout items',
              },
              content: {
                zh: 'React 移除 LayoutItem / LayoutItemProps，改用 FlexLayoutItem、GridLayoutItem、OverlayLayoutItem 及对应 Props。将 LayoutItem kind="flex|grid|overlay" 替换为匹配组件并移除 kind；必须放在对应布局或 Inspect 容器下。Vanilla 与 JSON IR 继续保留 kind，布局求解、itemKey 和子内容语义不变。',
                en: 'React removes LayoutItem / LayoutItemProps in favor of FlexLayoutItem, GridLayoutItem, OverlayLayoutItem, and their Props. Replace LayoutItem kind="flex|grid|overlay" with the matching component and omit kind; place it under the corresponding layout or Inspect container. Vanilla and JSON IR keep kind, with solving, itemKey, and child-content semantics unchanged.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-09-14',
          summary: {
            zh: '统一稀疏 Source 与领域解析，支持省略 LayoutItem key。',
            en: 'Unifies sparse Source and domain resolution and allows omitted LayoutItem keys.',
          },
          items: [
            {
              label: { zh: 'BREAKING：稀疏 Source', en: 'BREAKING: sparse Source' },
              content: {
                zh: '默认值在领域 resolve 中补全；factory、React 与 Vanilla 保留作者省略字段。LayoutItem key 可省略，有效 key 按容器内 Source 顺序确定且不写回 Source；显式重复 key 仍报错。',
                en: 'Defaults are completed during domain resolution; factories, React, and Vanilla preserve omitted author fields. LayoutItem keys may be omitted: effective keys follow container Source order without being written back. Duplicate explicit keys still fail.',
              },
            },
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
          version: 'alpha.1',
          date: '2026-08-28',
          items: [
            {
              label: { zh: 'React 接线', en: 'React wiring' },
              content: {
                zh: '布局组件在当前 React `Layout` 局部贡献同一 family definitions；`LayoutInspectLayout`、`LayoutInspectScope` 与 `InspectXxxLayout` 从可选 `/inspect` 入口提供。',
                en: 'Layout components contribute the same family Definitions locally to the current React `Layout`. `LayoutInspectLayout`, `LayoutInspectScope`, and `InspectXxxLayout` come from the optional `/inspect` entry.',
              },
            },
          ],
        },
      ],
    },
  ],
};
