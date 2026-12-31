# 静态格式导出与生态适配讨论记录

> **状态：方向讨论记录（不跟主仓版本），尚未建包，不冻结公开契约、仓库归属或实现排期。** 本文记录基于 `Scene` 的离线静态格式导出方向、前端生态调研结论、技术路线倾向与归属候选项，不改变当前主仓包拓扑或维护承诺。
>
> 关联：[`包拓扑`](./package-topology.md) · [`能力完备性与模块边界`](./capability-design.md) · [`场景表示、绘制顺序与后端边界`](../../packages/kernel/_notes/decisions/settled/scene-rendering.md) · [`Kernel v0.6 Roadmap`](../../packages/kernel/_notes/roadmaps/v0.6.md) · [`Library 能力库设计`](../../packages/library/_notes/architecture/library-design.md)

---

## 1. 背景与前提

Kernel 编译输出的 [`Scene`](../../packages/kernel/core/src/contract/scene/scene.ts) 已收敛为渲染无关的最大公约子集：5 种 [`ScenePrimitive`](../../packages/kernel/core/src/contract/scene/scene.ts)（`rect` / `ellipse` / `path` / `text` / `group`）+ `resources`（`paints` / `clips`）+ `layout`。文字度量、布局、样式解析、箭头与图案单元均已在编译期完成。

因此，静态离线格式导出只需单向消费公开 `Scene`（及 `@retikz/core` / `@retikz/math` / `@retikz/foundation`），天然通吃 Core、Standard、Plot、Chart、Table、Link、Lane 等所有上层领域产出，不反向侵入 IR 或 `Scene` 语义。

## 2. 常见图形格式盘点与首期聚焦

| 类别                     | 代表格式                                     | 定位与取舍                                                                                   |
| ------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Web / 通用预览（已有）   | SVG、PNG / JPEG / WebP                       | 已由 `@retikz/render` 覆盖（同时满足设计软件 Figma / Illustrator 矢量导入）                  |
| **办公生态（首期）**     | **OOXML DrawingML（PPTX / DOCX）**           | 核心不可替代场景：微软 Office / WPS 等商业汇报与文档的**原生可编辑图形**，并可联动母版主题色 |
| **出版固定版式（首期）** | **PDF**                                      | 核心不可替代场景：LaTeX 论文、印刷与正式报告的**高保真固定版式矢量**                         |
| 开发者白板（暂缓）       | draw.io（`.drawio`）、Excalidraw             | 格式公开较轻，但“拖节点连线跟着动”依赖拓扑语义而非纯 `Scene`，待真实需求或结合 Link 后再评估 |
| 风格化渲染（暂缓）       | 手绘 / 笔刷 / 动漫 / 水彩 / GPU 滤镜         | 详见第 4 节；接入与维护成本偏高，不纳入首期                                                  |
| 历史或私有格式（排除）   | EMF/WMF、EPS、ODF、Visio、DXF、`.key`/`.fig` | 已被 SVG / PDF / PPTX 替代、受众过窄或格式私有，不投入                                       |

首期聚焦 **OOXML（`@retikz/ooxml`）** 与 **PDF（`@retikz/pdf`）** 两个独立包，加上现有 SVG 与位图输出，即可覆盖绝大多数静态交付场景。两者不共享额外的 `export-core` 中间层，通用色彩/几何/Token 物化能力按需下沉到 `foundation` / `math` / `core`。

## 3. 首期两个包的生态调研与技术倾向

### 3.1 `@retikz/ooxml`（优先考虑，适配微软系列产品）

- **目标定位**：输出**原生可编辑 DrawingML**，同时提供两种消费形态：
  1. **XML Fragment 出口**（零打包依赖）：产出 DrawingML XML 片段及媒体/关系清单，供外部插入已有 `.pptx` / `.docx` 模板；
  2. **完整文件打包出口**：产出独立可打开的 `.pptx` / `.docx` 字节流（及往已有模板注图后重新打包）。
- **包名与子路径倾向**：`@retikz/ooxml`（与 `@retikz/pdf`、`@retikz/tex` 保持全仓单名风格对称，覆盖 DrawingML `a:` + 容器壳 `p:` / `w:` + OPC 打包整条链路），子路径按 `./pptx`、`./docx`（未来可扩展 `./xlsx` 图形层）划分。
- **前端生态调研结论**：
  - `PptxGenJS`（~6.5k Stars）：不支持嵌套分组（无 `p:grpSp` API）、不支持形状渐变（`a:gradFill`）、无 Fragment 出口，且强绑重型 `jszip`；
  - `docx`（~6.0k Stars）：偏向文档段落与表格编排，缺少完整的 `wpc` / `wpg` / `wps` 原生矢量图形与 `a:custGeom` API，矢量图默认走 SVG + PNG 嵌入；
  - 其余 TS `svg-to-pptx` 类项目均处极早期，无成熟底座。
- **技术实现倾向**：**手写 DrawingML 序列化 + 极简 OPC 骨架 + `fflate`（ZIP 压解包，~11KB、零依赖、ESM/TS 原生、浏览器与 Node 通用）**。
- **推进顺序与关键工程边界**：
  - 先落共享 DrawingML 内核 + PPTX（ECMA-376 核心标准，跨 PowerPoint / WPS / Keynote / Google Slides 兼容性好），再复用内核补 DOCX 容器壳（`wpc:wpc` / `wpg:wgp` / `wps:wsp` + `w:txbxContent` 段落文本 + `mc:AlternateContent` 兼容处理）；
  - 重点处理：`a:xfrm` 不支持剪切矩阵（无剪切分组保 `p:grpSp`，含旋转叠非等比缩放等剪切变换如 [`marker.ts`](../../packages/kernel/core/src/compile/scene/marker.ts) 烘焙进 `a:custGeom`）、`arc`/`ellipseArc` 转三次贝塞尔、[`node/emit.ts`](../../packages/kernel/core/src/compile/node/emit.ts) 产出的框文结构按需融合为单个带 `a:txBody` 的形状、能力差集（`clipRef` / `pattern` / `conicGradient` / `blendMode` / 组级透明度）的显式降级诊断，以及 ECMA-376 子元素严格顺序校验。

### 3.2 `@retikz/pdf`

- **问题不对称性**：PDF 矢量内容流（路径、矩阵、任意裁剪、渐变、Tiling Pattern、透明与混合模式）规范干净、与 `Scene` 高度契合；真正的重难点在 **TTF/OTF/CJK 字体解析与动态子集化**（`CIDFont` / `ToUnicode` CMap）及已有加密/压缩 PDF 修改，**字体子集化不应纯手写**。
- **前端生态调研结论**：
  - `PDFKit`（~10.7k Stars）：矢量与字体能力最全，内置 `fontkit` 支持 CJK 子集化，v0.20 已弱化核心 `Buffer`/`fs` 依赖；短板是浏览器打包体积偏大（standalone ~1.3MB），且不支持修改已有 PDF 模板；
  - `@cantoo/pdf-lib`（原停更 `Hopding/pdf-lib` 的活跃维护分支）：唯一主流支持读写修改已有 PDF 的纯 JS 库，但高层 API 缺渐变/图案/裁剪/混合模式，仍需下探操作符；
  - `jsPDF`（~31.3k Stars）：CJK 动态子集化与复杂矢量能力较弱，不推荐；
  - `fontkit`（~1.7k Stars）/ `subset-font`（HarfBuzz WASM）：专注字体解析与子集化。
- **技术实现倾向（二选一，待立项决定）**：
  1. **轻量长期路线**：自研轻量 PDF 矢量流 + `fflate`（FlateDecode 压缩）+ `fontkit`（字体解析与子集化），体积小、跨端统一且 100% 还原 `Scene` 矢量能力；
  2. **快速验证路线**：对外冻结 Retikz 独立契约，内部先封装 `PDFKit`（v0.20+），后续按需替换为轻量自研内核；若强需求往已有 PDF 模板插图，再评估结合 `@cantoo/pdf-lib`。

## 4. 风格化渲染后端调研备忘（暂缓）

讨论中也评估了手绘、墨线、动漫、水彩等风格化渲染方向，当前因接入与长期维护成本偏高暂缓，关键结论留档如下：

| 库 / 方向                                  | 现状（Stars / 维护）                              | 结论                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `Rough.js`                                 | ~21.7k Stars，已事实停更（`4.6.6`，2023-11）      | 纯几何逻辑稳定，但不宜暴露成公开契约；未来若做手绘，优先基于 `@retikz/math` 自研抖动与排线                                |
| `perfect-freehand`                         | ~5.9k Stars，低频维护（`1.2.3`，2025-02）         | 纯数学无 DOM 依赖，适合把路径转带笔锋轮廓                                                                                 |
| `PixiJS v8` + `pixi-filters v6`            | ~49.1k / ~1.2k Stars，活跃维护，支持 WebGL/WebGPU | GPU 滤镜（描边、网点、排线、Bloom、像素、自定义水彩/赛璐珞 Shader）唯一成熟活跃方案，但强绑浏览器 GPU、不产矢量、接入偏重 |
| `p5.brush` / `Zdog` / `glfx.js` / `Isomer` | 依赖 p5.js 或停更/趋缓                            | 不适合直接作为生产依赖接入                                                                                                |

若未来重启手绘/漫画风，优先拆分为**纯 `Scene → Scene` 矢量风格变换**（可复用下游 SVG / Canvas / PDF / OOXML），与重度浏览器 GPU 滤镜后端解耦。

## 5. 归属定位、社区治理与启动时机（待思考）

导出包本质上是**消费 `Scene` 的外围生态适配**，而非核心绘图内核。已明确排除放入 `packages/kernel/`（不进 kernel lockstep）与 `packages/library/`（保持 `library` 专注跨领域复用的输入侧绘图能力库，不与输出后端混置）。

结合 Vite、PixiJS、Astro、Nuxt、React Native、AntV 等开源项目经验，后续归属在以下候选中抉择：

| 候选方案                     | 仓库与 Scope                                                                                 | 利弊判断                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **倾向：同组织独立生态仓**   | 独立仓库（如 `retikz-export` / `retikz-ecosystem`），继续使用 `@retikz/ooxml`、`@retikz/pdf` | 同 Vite / PixiJS / Astro 模式：与主仓 CI 和维护负担彻底解耦；强制通过公开 npm 契约消费 `Scene` 倒逼核心完备；避免早期无外部维护者时自建 `community` scope 造成认知分裂 |
| 备选 A：主仓独立分组         | 主仓 `packages/export/*`，独立 release group                                                 | 联调成本最低，但会持续卷入主仓 CI、依赖升级与大重构联动维护                                                                                                            |
| 备选 B：独立社区组织与 Scope | 独立 org + `@retikz-community/*`                                                             | 仅在外部社区贡献者成规模后成立；当前阶段第三方扩展可先通过命名规范（如 `retikz-export-*`）自然生长                                                                     |

**建议启动窗口**：待主仓 Kernel v0.6 的 `Scene.tokens` 与 `resolveSceneTokens` 契约稳定后再正式立项，既避免 v0.x 跨仓频繁同步 breaking change，又能一次性打通 PPTX 母版主题色（`a:schemeClr`）与 DOCX/PDF 纯值物化路径。

## 6. 后续待定问题

- 最终落仓决策：采用同组织独立生态仓，还是主仓新增 `packages/export/*` 分组。
- `@retikz/ooxml` 首期范围：是否先聚焦 `./pptx`（Fragment + 独立打包 + 模板插入），稳定后再补 `./docx`。
- `@retikz/pdf` 首期实现路线：自研轻量矢量流 + `fontkit`，还是先封 `PDFKit`；是否需要“往已有 PDF 模板插图”。
- `@retikz/cli` 未来接入外部导出包的插件或可选依赖约定。
