import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { standardSchemaLocalizations } from '../../src/modules/docs/components/mdx-content/zod-schema/standard-schema-localizations';
import { translateDrawApiReference } from './draw.en';
import { embedApiReferenceMdx } from './embedded-reference';
import { writeReferenceFile } from './merged-reference';
import { translateNodeApiReference } from './node.en';
import { translateScopeApiReference } from './scope.en';
import { createStandardApiReferenceMdx } from './standard-schema';
import type { ApiReferencePackageConfig } from './tex';

const repositoryRoot = path.resolve(import.meta.dirname, '../../../..');

const pages = {
  Legend: {
    react: [
      'Legend',
      'LegendProps',
      'LegendTitle',
      'LegendTitleProps',
      'LegendItem',
      'LegendItemProps',
      'LegendRamp',
      'LegendRampProps',
      'LegendTick',
      'LegendTickProps',
    ],
    vanilla: ['legend', 'LegendOptions', 'legendInputEmbedAdapter'],
    core: [
      'InputLegendConfig',
      'IRLegend',
      'IRLegendItem',
      'IRLegendItemsContent',
      'IRLegendTick',
      'IRLegendRampContent',
      'createLegend',
      'legendDefinition',
      'legendProvider',
      'legendProviderContribution',
    ],
  },
  Surface: {
    react: ['Surface', 'SurfaceProps'],
    vanilla: ['surface', 'SurfaceOptions', 'surfaceInputEmbedAdapter'],
    core: [
      'InputSurfaceConfig',
      'IRSurface',
      'InputSurfaceFrame',
      'calculateSurfaceContentProposal',
      'layoutSurfaceFrame',
      'createSurface',
      'surfaceDefinition',
      'surfaceProvider',
      'surfaceProviderContribution',
    ],
  },
  Axes: {
    react: ['Axes', 'AxesProps'],
    vanilla: ['axes', 'AxesOptions', 'axesInputEmbedAdapter'],
    core: ['InputAxesConfig', 'IRAxes', 'createAxes', 'axesDefinition', 'axesProvider'],
  },
  Grid: {
    react: ['Grid', 'GridProps'],
    vanilla: ['grid', 'GridOptions', 'gridInputEmbedAdapter'],
    core: ['InputGridConfig', 'IRGridLine', 'IRGrid', 'createGrid', 'gridDefinition', 'gridProvider'],
  },
} as const;

const translations: Readonly<Partial<Record<string, string>>> = {
  '图例完整能力贡献，包含图例自身及其依赖的轨道布局提供器':
    'Complete provider contribution for Legend, including its track layout dependency.',
  '调用 `createSurface` 创建承托面板时的输入配置，省略固定的 `namespace` 与 `type` 标识字段':
    'Input configuration for createSurface, omitting the fixed namespace and type discriminators.',
  除命名空间与节点类型外的承托面板配置: 'Surface configuration without the namespace and node type',
  '构造标准承托面板的 IR 节点对象，自动填充 `namespace` 与 `type` 标识字段':
    'Creates a standard Surface IR node, automatically filling namespace and type.',
  '承托面板完整能力贡献，包含面板自身及其依赖的路径裁剪提供器':
    'Complete provider contribution for Surface, including its path clip dependency.',
  '绘制静态笛卡尔参考坐标轴的声明式 React 组件，对应 `@retikz/standard/presentation` 的 `axes` 复合图元':
    'React component for the static Cartesian axes composite in @retikz/standard/presentation',
  '静态笛卡尔参考坐标轴组件 `Axes` 的属性配置': 'Props for the Axes component',
  '支持配置共享原点与原点标签、横纵双轴的正负方向长度、端点箭头、规则或显式刻度、刻度标签以及轻量投影网格':
    'Configure a shared origin and label, positive and negative axis lengths, arrows and regular or custom ticks.',
  '直接对应 `@retikz/standard-vanilla/presentation` 的 `AxesOptions`，用于配置共享原点、横纵双轴长度、基线箭头、刻度、辅助网格与静态标签':
    'Maps directly to `AxesOptions` from `@retikz/standard-vanilla/presentation` for configuring the shared origin, axis lengths, arrows, ticks, grid, and labels.',
  'Vanilla 坐标轴工厂的选项，直接使用 Standard 的复合图元配置':
    'Options for the Vanilla axes factory, directly reusing the Standard composite config.',
  '坐标轴在 Vanilla 场景中的嵌入适配器': 'Axes embed adapter for Vanilla scenes',
  '在场景归一化阶段将 `AxesOptions` 转为坐标轴复合节点，并自动附带坐标轴编译能力所需的依赖提供器':
    'Converts `AxesOptions` into a composite and collects dependencies during normalization.',
  '创建可嵌入 Vanilla 场景的坐标轴图元': 'Creates Cartesian axes for embedding in a Vanilla scene.',
  '返回的嵌入对象在场景归一化阶段通过 `axesInputEmbedAdapter` 下沉为坐标轴复合节点；若 `options.id` 已指定，会同步作为该嵌入对象的标识':
    'The embed is expanded by axesInputEmbedAdapter during normalization.',
  '坐标轴的原点、双轴刻度及作用域配置': 'Origin, axis ticks and scope options',
  '可直接作为 Vanilla 场景子节点的坐标轴嵌入对象': 'Axes embed usable as a Vanilla scene child',
  '创建坐标轴复合图元时的作者输入类型，省略固定的 `namespace` 与 `type` 标识字段':
    'Author input without the fixed namespace and type fields',
  静态笛卡尔参考坐标轴的持久化复合图元输入类型: 'Persistent input for static Cartesian reference axes',
  '坐标轴复合图元的核心能力定义，关联校验模式与下沉编译入口':
    'Core definition for axes, including validation and staged compilation',
  向核心编译管线注册坐标轴复合图元的依赖提供器: 'Registers the axes composite with the core compiler.',
  构造持久化的坐标轴复合图元: 'Creates persistent Cartesian axes.',
  '坐标轴的原点、双轴及作用域配置': 'Origin, axes and scope options',
  "附带标准命名空间与 `'axes'` 类型标识的坐标轴复合图元": 'Composite with the standard namespace and axes type',
  '绘制规则笛卡尔背景网格的声明式 React 组件，对应 `@retikz/standard/presentation` 的 `grid` 复合图元':
    'React component for the regular Cartesian background grid in @retikz/standard/presentation',
  '规则笛卡尔网格组件 `Grid` 的属性配置': 'Props for the Grid component',
  '支持通过双角点或中心点加宽高定义网格范围，并可分别配置横纵网格线间距、对齐基准、主网格线以及外框绘制顺序':
    'Define a rectangle by two corners or by center and size. Set horizontal and vertical line spacing and styles separately.',
  '直接对应 `@retikz/standard-vanilla/presentation` 的 `GridOptions`，用于配置网格边界、横纵线间距、主网格线覆盖与可选外框':
    'Maps directly to `GridOptions` from `@retikz/standard-vanilla/presentation` for configuring grid bounds, spacing, major lines, and optional border.',
  'Vanilla 网格工厂的选项，直接使用 Standard 的复合图元配置':
    'Options for the Vanilla grid factory, directly reusing the Standard composite config.',
  '网格在 Vanilla 场景中的嵌入适配器': 'Grid embed adapter for Vanilla scenes',
  '在场景归一化阶段将 `GridOptions` 转为网格复合节点，并自动附带网格编译能力所需的依赖提供器':
    'Converts `GridOptions` into a composite and collects dependencies during normalization.',
  '创建可嵌入 Vanilla 场景的网格图元': 'Creates a grid for embedding in a Vanilla scene.',
  '返回的嵌入对象在场景归一化阶段通过 `gridInputEmbedAdapter` 下沉为网格复合节点；若 `options.id` 已指定，会同步作为该嵌入对象的标识':
    'The embed is expanded by gridInputEmbedAdapter during normalization.',
  '网格的边界范围、网格线、可选外框及作用域配置': 'Grid bounds, lines, optional border and scope settings',
  '可直接作为 Vanilla 场景子节点的网格嵌入对象': 'Grid embed usable as a Vanilla scene child',
  '创建网格复合图元时的作者输入类型，省略固定的 `namespace` 与 `type` 标识字段':
    'Author input without the fixed namespace and type fields',
  规则笛卡尔网格的持久化复合图元输入类型: 'Persistent input for a regular Cartesian grid',
  单方向网格线配置的持久化输入类型: 'Persistent input for lines in one direction',
  '网格复合图元的核心能力定义，关联校验模式与下沉编译入口':
    'Core definition for a grid, including validation and staged compilation',
  向核心编译管线注册网格复合图元的依赖提供器: 'Registers the grid composite with the core compiler.',
  构造持久化的网格复合图元: 'Creates a persistent grid.',
  '网格的边界、线条、可选外框及作用域配置': 'Grid bounds, lines, optional border and scope settings',
  "附带标准命名空间与 `'grid'` 类型标识的网格复合图元": 'Composite with the standard namespace and grid type',
  '为单个子画布或图元提供背景填充、边框描边、内边距、圆角与溢出裁剪包装的承托面板组件':
    'Wraps a single drawing or primitive with a background, border, padding, rounded corners and overflow clipping.',
  '承托面板组件 `Surface` 的属性配置': 'Props for the Surface panel',
  '对应 `@retikz/standard/presentation` 的 `surface` 复合图元，要求 `children` 恰好解析为单个绘图子元素':
    'The surface composite in @retikz/standard/presentation requires children to resolve to exactly one drawing element.',
  '继承 `@retikz/standard/presentation` 的 `IRSurface`（内边距、背景填充、边框描边、圆角半径、溢出裁剪与作用域属性），并将底层 `child` 槽位映射为必须包含单个合法绘图元素的 React `children`':
    'Inherits padding, fill, stroke, corner radius, clipping and scope properties from IRSurface, mapping its child slot to a single React drawing element.',
  '被承托面板包裹的单个绘图子元素，支持核心图元、语法糖或高层复合组件':
    'One drawing child, including core primitives, sugar and higher-level components',
  '在 Vanilla 场景中创建承托面板的输入配置': 'Input for a Surface in a Vanilla scene',
  '定义面板的背景、边框、内边距与裁剪等表现属性以及所包裹的唯一子内容，可显式指定持久化到节点与底层作用域上的标识':
    'Specifies the background, border, padding, clipping and single child. An explicit ID can be persisted on the node and its underlying scope.',
  '承托面板包裹的唯一子内容，在场景归一化阶段展开并自动收集其编译依赖与运行时输入':
    'The only child. Scene normalization expands it and collects its compile dependencies and runtime inputs.',
  '可选的显式标识，既用作嵌入对象标识，也会持久化到生成的承托面板复合节点与底层作用域上':
    'Optional embed ID, persisted on the generated panel and underlying scope',
  '承托面板唯一子内容的输入类型，接受任意可参与 Vanilla 场景归一化的子节点':
    'A single child accepted by Vanilla scene normalization',
  '承托面板在 Vanilla 场景中的嵌入适配器': 'Surface embed adapter for Vanilla scenes',
  '在 `normalizeScene` 阶段归一化唯一子内容，生成承托面板复合节点，并自动附带承托面板、路径裁剪及子内容所需的编译依赖提供器、重映射路径后的运行时输入绑定与作者定位信息。若未通过 `normalizeScene` 提供 `normalizeChildren`，或子内容未能归一化为恰好一个子节点，下沉时会抛出 `RetikzStandardError`':
    'Normalizes the single child during normalizeScene, generates the composite and collects dependencies and runtime inputs.',
  '创建可嵌入 Vanilla 场景的承托面板图元': 'Creates a Surface for embedding in a Vanilla scene.',
  '返回的嵌入对象在场景归一化阶段通过 `surfaceInputEmbedAdapter` 下沉为承托面板复合节点；若 `options.id` 已指定，会同步作为该嵌入对象的标识':
    'The embed is expanded by surfaceInputEmbedAdapter during scene normalization.',
  '承托面板的外观、裁剪、内边距配置与唯一子内容': 'Appearance, clipping, padding and the single child',
  '可直接作为 Vanilla 场景子节点的承托面板嵌入对象': 'Surface embed usable as a Vanilla scene child',
  标注并原样返回承托面板的唯一子内容输入: 'Types and returns the sole Surface child unchanged.',
  '该函数在运行时直接透传传入的子节点，便于在配置对象外独立声明并借助类型检查约束承托面板的唯一子内容':
    'Use this identity function to type-check the child separately from the panel configuration.',
  '将由承托面板包裹的 Vanilla 子内容': 'Vanilla content to wrap',
  与参数相同的子内容引用: 'The original child reference',
  '标准承托面板复合节点的可序列化 IR 类型，允许省略带有默认值的盒模型字段':
    'Serializable Surface IR. Box model fields with defaults may be omitted.',
  '仅控制内容提案、外框和装饰的面板配置，不含子项与作用域。':
    'Panel options for content constraints, frame and decoration, excluding child and scope.',
  '承托面板复合节点的标准定义，声明其输入校验规则与测量编译入口':
    'Surface definition with input validation and layout and output callbacks',
  '用于向编译器依赖注册表提供承托面板复合节点定义的依赖提供器，声明对路径裁剪能力的依赖':
    'Registers the Surface definition and its dependency on path clipping.',
  '从父提案扣除内边距，得到内容提案。': 'Subtracts padding from the parent proposal to obtain content constraints.',
  面板配置: 'Panel configuration',
  外框的双轴约束: 'Outer constraints on both axes',
  扣除内边距后的双轴约束: 'Both axes with padding removed',
  当精确尺寸或上限不能容纳内边距时抛出面板错误:
    'Throws a panel error when padding exceeds an exact size or upper bound.',
  '构造标准承托面板的 IR 节点对象，返回输入配置的浅拷贝': 'Creates Surface IR as a shallow copy of its configuration.',
  '完整的承托面板 IR 配置': 'Complete Surface IR configuration',
  '可用于文档树或序列化的承托面板 IR 对象': 'Surface IR for serialization or use in a document tree',
  '由内容的局部占位与槽尺寸求外框，不查询子项或生成图元':
    'Computes the frame from local allocation and slot size without querying children or emitting primitives.',
  '由内容的局部占位与槽尺寸求外框，不查询子项或生成图元。':
    'Computes the frame from local allocation and slot size without querying children or emitting primitives.',
  面板盒模型与装饰: 'Box model and decoration',
  '外框提案，不是已扣除内边距的内容提案': 'Outer proposal before subtracting padding',
  已选内容的实际占位及其槽尺寸: 'Actual allocation and slot size of selected content',
  '原点在左上角的外框、内容平移以及可选装饰声明':
    'Frame with top-left origin, content translation and optional decorations',
  '绘制结构化图例的声明式无头组件，对应 `@retikz/standard/presentation` 的 `legend` 复合图元':
    'Headless React component for the `legend` composite in `@retikz/standard/presentation`',
  '图例组件 `Legend` 的属性配置联合类型，按 `kind` 判别离散条目形态（`LegendItemsFormProps`）与连续色带形态（`LegendRampFormProps`）':
    'Props for `Legend`, discriminated by `kind` into discrete items (`LegendItemsFormProps`) and a continuous ramp (`LegendRampFormProps`)',
  '通过 `kind` 显式区分两种互斥形态：\n- 离散条目形态（`LegendContentKind.Items`）：在 `children` 中组合可选的单个 `LegendTitle` 与若干 `LegendItem`\n- 连续色带形态（`LegendContentKind.Ramp`）：在 `children` 中组合可选的单个 `LegendTitle`、必填且唯一的 `LegendRamp` 与若干 `LegendTick`':
    'Choose one form with `kind`:\n- Discrete (`LegendContentKind.Items`): an optional `LegendTitle` and any number of `LegendItem` children.\n- Continuous (`LegendContentKind.Ramp`): an optional `LegendTitle`, exactly one `LegendRamp`, and any number of `LegendTick` children.',
  '当前元素在同级列表中的稳定声明身份，映射到 IR 的 `key` 字段；不会读取 React 保留的 `key` 属性':
    'Stable identity among siblings, mapped to the IR field `key`. React’s reserved `key` prop is not read.',
  '可选的单个 `LegendTitle` 与按声明顺序排列的若干 `LegendItem` 标记组件（允许用 `Fragment` 分组）':
    'An optional `LegendTitle` and ordered `LegendItem` markers, optionally grouped in a `Fragment`',
  指定当前图例采用离散条目形态: 'Selects discrete items',
  '可选的单个 `LegendTitle`、必填且唯一的 `LegendRamp` 以及按声明顺序排列的若干 `LegendTick` 标记组件（允许用 `Fragment` 分组）':
    'An optional `LegendTitle`, exactly one `LegendRamp`, and ordered `LegendTick` markers, optionally grouped in a `Fragment`',
  指定当前图例采用连续色带形态: 'Selects a continuous ramp',
  '声明图例标题的语义标记组件，必须作为 `Legend` 的直接子元素使用（允许包裹在 `Fragment` 内）':
    'Title marker placed directly inside `Legend`, optionally in a `Fragment`',
  '图例标题标记组件 `LegendTitle` 的属性配置': 'Props for the `LegendTitle` marker',
  '每个 `Legend` 至多包含一个 `LegendTitle`，独立渲染时会抛出 `RetikzStandardError`':
    'Each `Legend` accepts at most one `LegendTitle`. Rendering it alone throws `RetikzStandardError`.',
  '表示图例标题的纯文本或单个可转换 React 绘图元素':
    'Plain text or one convertible React drawing element for the title',
  '声明单个离散图例项的语义标记组件，仅可作为离散条目形态 `Legend` 的直接子元素使用（允许包裹在 `Fragment` 内）':
    'Discrete item marker placed directly inside a discrete `Legend`, optionally in a `Fragment`',
  '离散图例项标记组件 `LegendItem` 的属性配置': 'Props for the `LegendItem` marker',
  '独立渲染或在非离散形态 `Legend` 中使用时会抛出 `RetikzStandardError`':
    'Rendering this marker alone or outside a discrete `Legend` throws `RetikzStandardError`.',
  紧随视觉样本显示的纯文本或单个可选说明标签绘图元素:
    'Optional plain text or drawing element for the label following the sample',
  '条目在当前图例内可选的稳定非空唯一标识，映射到标准图例项的 `key` 字段；省略时在解析阶段自动生成唯一键':
    'Optional stable, nonblank identifier unique within this legend, mapped to the item’s `key`; generated automatically when omitted',
  '直观展示该条目样式的单个可转换 React 绘图元素': 'One convertible React drawing element showing the item’s style',
  '声明连续色带视觉样本的语义标记组件，仅可作为连续色带形态 `Legend` 的直接子元素使用（允许包裹在 `Fragment` 内）':
    'Continuous sample marker placed directly inside a continuous `Legend`, optionally in a `Fragment`',
  '连续色带样本标记组件 `LegendRamp` 的属性配置': 'Props for the `LegendRamp` marker',
  '每个连续色带形态 `Legend` 必须且只能包含一个 `LegendRamp`，独立渲染时会抛出 `RetikzStandardError`':
    'Each continuous `Legend` requires exactly one `LegendRamp`. Rendering it alone throws `RetikzStandardError`.',
  '呈现连续渐变或标尺样式的单个可转换 React 绘图元素':
    'One convertible React drawing element for the gradient or scale',
  '声明连续色带刻度的语义标记组件，仅可作为连续色带形态 `Legend` 的直接子元素使用（允许包裹在 `Fragment` 内）':
    'Tick marker placed directly inside a continuous `Legend`, optionally in a `Fragment`',
  '连续图例刻度标记组件 `LegendTick` 的属性配置': 'Props for the `LegendTick` marker',
  '独立渲染或在非连续形态 `Legend` 中使用时会抛出 `RetikzStandardError`':
    'Rendering this marker alone or outside a continuous `Legend` throws `RetikzStandardError`.',
  标注该刻度含义的纯文本或单个可选说明标签绘图元素: 'Optional plain text or drawing element labeling this tick',
  '刻度在当前图例内可选的稳定非空唯一标识，映射到标准图例刻度的 `key` 字段；省略时在解析阶段自动生成唯一键':
    'Optional stable, nonblank identifier unique within this legend, mapped to the tick’s `key`; generated automatically when omitted',
  '刻度沿连续样本主轴的归一化位置（范围 `0` 到 `1`），需按声明顺序非递减':
    'Normalized position along the sample’s main axis, from `0` to `1`. Offsets must not decrease in authored order.',
  '在 Vanilla 场景中创建图例的输入配置': 'Input for a legend in a Vanilla scene',
  '允许在标题、离散图例项的样本与标签、以及连续色带的样本与刻度标签等插槽中直接传入任意 Vanilla 子内容（标题与标签亦支持纯文本简写），由场景归一化阶段统一展开为可序列化的子节点':
    'The title, samples, item labels, and tick labels accept Vanilla children (the title and labels also accept plain text strings). Scene normalization converts each non-string slot to one serializable child.',
  "图例主体内容，按 `kind` 互斥选择离散图例项列表（`'items'`）或连续色带（`'ramp'`）":
    "Either discrete items (`'items'`) or a continuous ramp (`'ramp'`), selected by `kind`",
  '可选的图例标题，接受纯文本或任意可归一化为单个子节点的绘制内容':
    'Optional title accepting plain text or drawing content that normalizes to one child',
  '图例在 Vanilla 场景中的嵌入适配器': 'Vanilla embed adapter for legends',
  '在 `normalizeScene` 阶段批量归一化标题与主体各内容插槽（离散项的样本与标签，或连续色带的样本与刻度标签），构造图例复合节点并汇总图例及各插槽的编译依赖提供器、路径重映射后的运行时输入绑定与作者定位信息。若未通过 `normalizeScene` 提供 `normalizeChildren`，或任一插槽未能归一化为恰好一个子节点，下沉时会抛出 `RetikzStandardError`':
    'During `normalizeScene`, the adapter normalizes the title and body slots in a batch, creates the legend composite, and collects providers, remapped runtime bindings, and authoring locations. It throws `RetikzStandardError` if `normalizeChildren` is unavailable or any slot fails to produce exactly one child.',
  '创建可嵌入 Vanilla 场景的图例图元': 'Creates a legend for a Vanilla scene',
  '返回的嵌入对象在场景归一化阶段通过 `legendInputEmbedAdapter` 下沉为图例复合节点；若 `options.id` 已指定，会同步作为该嵌入对象的标识':
    'The `legendInputEmbedAdapter` lowers the embed to a legend composite during scene normalization. If supplied, `options.id` also identifies the embed.',
  '图例的布局、标题、离散项或连续色带内容及样式配置': 'Layout, title, discrete items or continuous ramp, and styling',
  '可直接作为 Vanilla 场景子节点的图例嵌入对象': 'A legend embed ready to use as a Vanilla scene child',
  '调用 `createLegend` 创建图例时的输入配置，省略固定的 `namespace` 与 `type` 标识字段':
    'Input for `createLegend` without the fixed `namespace` and `type` fields',
  '标准图例复合节点的可序列化 IR 类型': 'Serializable IR for the legend composite',
  '离散图例项的可序列化 IR 类型': 'Serializable IR for a discrete legend item',
  '离散图例内容的可序列化 IR 输入类型，允许省略带有默认值的布局选项':
    'Serializable input for discrete legend content. Layout options with defaults may be omitted.',
  '连续图例内容的可序列化 IR 输入类型，允许省略带有默认值的方向与间距选项':
    'Serializable input for a continuous ramp. Direction and spacing may be omitted.',
  '连续图例刻度的可序列化 IR 类型': 'Serializable IR for a continuous legend tick',
  标准图例编译后输出的结构化布局产物联合类型: 'Union of the layout artifacts produced when compiling a legend',
  '由 `legendDefinition` 推导的图例编译产物外层封装类型': 'Compile artifact envelope inferred from `legendDefinition`',
  '图例复合节点的标准定义，声明其输入校验规则与编译管线': 'Defines the legend input schema and compiler pipeline',
  用于向编译器依赖注册表提供图例复合节点定义的依赖提供器:
    'Provides the legend composite definition to the compiler dependency registry',
  '构造标准图例的 IR 节点对象，自动填充 `namespace` 与 `type` 标识字段':
    'Creates a legend IR node with fixed `namespace` and `type` fields',
  除命名空间与节点类型外的图例配置: 'Legend configuration without the namespace and node type',
  '可直接用于文档树或序列化的图例 IR 对象': 'A legend IR object ready for a document tree or serialization',
  互斥的离散图例项或连续色带内容: 'Mutually exclusive discrete legend entries or continuous color-ramp content',
  '可选的图例标题，接受文本或绘制子内容': 'Optional legend title accepting text or drawing content',
  标识复合组件领域产物: 'Identifies a composite component domain artifact',
  产物所属复合组件的注册命名空间: 'Registered namespace of the composite component that owns the artifact',
  产生该产物的最终编译出现位置: 'Final compilation occurrence that produced this artifact',
  产物所属复合组件的注册类型: 'Registered type of the composite component that owns the artifact',
  '通过组件产物 schema 校验的领域结果': 'Domain result validated by the component artifact schema',
  选择离散项列表或连续样本刻度的互斥内容分支: 'Select either discrete entries or a continuous sample with ticks',
  按作者顺序排列的样本与标签项: 'Samples and labels in authored order',
  'Standard Legend 的 React Tier 2 无头 authoring 组件':
    'React Tier 2 headless authoring component for Standard Legend',
  'React Legend 的两个显式无头 authoring form': 'Two explicit headless React Legend authoring forms',
  'Standard Legend 标题 marker 的属性': 'Props of the Standard Legend title marker',
  'Standard Legend 离散条目 marker 的属性': 'Props of the Standard Legend item marker',
  'Standard Legend 连续样本 marker 的属性': 'Props of the Standard Legend ramp marker',
  'Standard Legend 连续刻度 marker 的属性': 'Props of the Standard Legend tick marker',
  '声明 Legend 标题，只能作为 Legend 的直接 child': 'Declare a title as a direct Legend child',
  '声明 Legend 离散条目，只能作为 items Legend 的直接 child': 'Declare a discrete entry as a direct items Legend child',
  '声明 Legend 连续样本，只能作为 ramp Legend 的直接 child':
    'Declare a continuous sample as a direct ramp Legend child',
  '声明 Legend 连续刻度，只能作为 ramp Legend 的直接 child': 'Declare a continuous tick as a direct ramp Legend child',
  '转换为唯一标题 IRChild 的 React element': 'React element converted to exactly one title IRChild',
  'Legend 内稳定且唯一的条目标识': 'Stable item identity unique within this Legend',
  '转换为唯一视觉样本 IRChild 的 React element': 'React element converted to exactly one visual sample IRChild',
  '转换为可选标签 IRChild 的 React element': 'React element converted to an optional label IRChild',
  '转换为唯一连续视觉样本 IRChild 的 React element': 'React element converted to exactly one continuous sample IRChild',
  'Legend 内稳定且唯一的刻度标识': 'Stable tick identity unique within this Legend',
  沿连续样本主轴的归一化位置: 'Normalized position along the continuous sample main axis',
  '转换为可选刻度标签 IRChild 的 React element': 'React element converted to an optional tick-label IRChild',
  'Standard Legend 的 framework-neutral authoring 输入': 'Framework-neutral Standard Legend authoring input',
  '创建 Legend 时允许省略固定 discriminator 与 schema 默认字段的输入':
    'Legend input allowing fixed discriminators and schema defaults to be omitted',
  '创建稀疏持久化的 Standard Legend composite': 'Create a sparse persistent Standard Legend composite',
  'Standard Legend 的官方 Core layout-aware composite definition':
    'Official layout-aware Core composite definition for Standard Legend',
  'Standard Legend 的 typed artifact': 'Typed artifact of Standard Legend',
  'Legend definition 推导出的公开 compile artifact envelope':
    'Public compile artifact envelope derived from the Legend definition',
  '持久化的 Legend 离散条目': 'Persistent discrete Legend item',
  '持久化的 Legend 离散内容': 'Persistent discrete Legend content',
  '持久化的 Legend 连续刻度': 'Persistent continuous Legend tick',
  '持久化的 Legend 连续样本内容': 'Persistent continuous Legend sample content',
  '显式选择离散条目 form': 'Explicitly select the discrete-items form',
  'LegendTitle 与按声明顺序排列的 LegendItem marker': 'LegendTitle and LegendItem markers in authored order',
  '显式选择连续样本 form': 'Explicitly select the continuous-ramp form',
  'LegendTitle、唯一 LegendRamp 与按声明顺序排列的 LegendTick marker':
    'LegendTitle, exactly one LegendRamp, and LegendTick markers in authored order',
  'Standard Surface 的官方 Core layout-aware composite definition':
    'Official layout-aware Core composite definition for Standard Surface',
  '恰好一个可转换为 Core IR 的 Kernel、Sugar 或 Tier 2 child':
    'Exactly one Kernel, Sugar, or Tier 2 child convertible to Core IR',
  'Surface 唯一 child 的作者侧输入': 'Authoring input for the single Surface child',
  'Surface 输入可显式指定持久化 Scope id': 'Surface input with an optional persistent Scope id',
  '要持久化到 Surface IR 的显式身份': 'Explicit identity to persist in Surface IR',
  '唯一 child 与其可选 Tier 2 依赖': 'The single child and its optional Tier 2 dependencies',
  '创建由 Surface adapter 在根 Scene traversal 中归一化的唯一 child 输入':
    'Create input for the single child normalized by the Surface adapter during root Scene traversal',
  'Surface 的公开 authoring 输入': 'Public Surface authoring input',
  '稀疏持久化 Standard Surface composite': 'Sparse persistent Standard Surface composite',
  '创建稀疏 Standard Surface composite': 'Create a sparse Standard Surface composite',
  '持久化的单个 Grid 方向线条配置': 'Persistent line configuration for one Grid direction',
  产生该产物的最终编译位置定位符: 'Final compilation occurrence locator that produced this artifact',
  组件产出的领域数据: 'Domain payload emitted by the composite',
  '从父提案扣除内边距，得到内容提案': 'Subtract padding from the parent proposal to obtain the content proposal',
  '面板盒模型与装饰配置（仅读取内边距参与扣减）': 'Panel box model and decoration (only padding is read)',
  '当精确提案或范围上限小于面板内边距时抛出 `RetikzStandardError`（错误码 `PipelineInvariant`）':
    'Throws `RetikzStandardError` (`PipelineInvariant`) when an exact proposal or range upper bound is smaller than padding',
  '仅控制内容提案、外框和装饰的面板配置，不含子项与作用域':
    'Panel configuration controlling only content proposal, outer frame, and decoration, without child or scope fields',
};

/** Node 与 Path 的继承字段复用各自的人工译文 */
const translateSharedApiReference = (source: string): string => {
  if (translations[source] !== undefined) return translations[source];

  try {
    return translateDrawApiReference(source);
  } catch {
    try {
      return translateNodeApiReference(source);
    } catch {
      return translateScopeApiReference(source);
    }
  }
};

/** 公开声明的英文文案；通用字段沿用已有翻译，缺译由生成器拒绝 */
const translatePresentationApiReference = (source: string): string =>
  translations[source] ??
  translateSharedApiReference(
    source
      .replace('可省略默认值的包络装饰', 'Envelope decoration with optional defaults')
      .replace(/React (\w+) 组件接受的 Standard authoring 输入/g, 'Standard authoring input accepted by React $1')
      .replace(/Standard (\w+) 的 React Tier 2 authoring 组件/g, 'React Tier 2 authoring component for Standard $1')
      .replace(/Standard (\w+) 的 InputEmbed adapter/g, 'InputEmbed adapter for Standard $1')

      .replace(
        /创建由 (\w+)InputEmbedAdapter 下沉的 Standard (\w+) embed/g,
        'Create a Standard $2 embed lowered by $1InputEmbedAdapter',
      )
      .replace(/组装持久化的 Standard (\w+) composite/g, 'Assemble a persistent Standard $1 composite')
      .replace(/持久化的 Standard (\w+) composite/g, 'Persistent Standard $1 composite')
      .replace(
        /创建 (\w+) 时允许省略固定 discriminator 的输入/g,
        'Input for creating $1 with fixed discriminators omitted',
      )
      .replace(/Standard (\w+) 的官方 Core composite definition/g, 'Official Core composite definition for Standard $1')
      .replace(/(\w+) 的 Core Composite dependency provider/g, 'Core composite dependency provider for $1')
      .replace('单个 Grid 方向的线条输入配置', 'Line configuration for one Grid direction'),
  );

/** 按组件合页生成呈现家族的三个公开入口 */
export const writeStandardPresentationApiReferences = async (
  outputRoot: string,
  names: ReadonlyArray<keyof typeof pages> = Object.keys(pages) as Array<keyof typeof pages>,
): Promise<void> => {
  for (const name of names) {
    const page = pages[name];
    const owners = [
      { suffix: '-react', symbols: page.react },
      { suffix: '-vanilla', symbols: page.vanilla },
      { suffix: '', symbols: page.core },
    ];
    const directory = path.resolve(outputRoot, name.toLowerCase(), '_includes');
    mkdirSync(directory, { recursive: true });

    for (const lang of ['zh', 'en'] as const) {
      const sections: Array<string> = [];

      for (const owner of owners) {
        const packageName = `@retikz/standard${owner.suffix}`;
        const packageDirectory = `packages/library/standard${owner.suffix}`;
        const config: ApiReferencePackageConfig = {
          packageName: `${packageName}/presentation`,
          packageDirectory,
          tsconfigPath: path.resolve(repositoryRoot, packageDirectory, 'tsconfig.json'),
          translate: translatePresentationApiReference,
          schemaLocalizations: standardSchemaLocalizations,
          entries: [
            {
              source: path.resolve(repositoryRoot, packageDirectory, 'src/presentation/index.ts'),
              title: { zh: `\`${packageName}\``, en: `\`${packageName}\`` },
              symbols: owner.symbols,
              declarationOnlySymbols: [
                `${name[0].toLowerCase()}${name.slice(1)}Definition`,
                `${name[0].toLowerCase()}${name.slice(1)}Provider`,
                `${name[0].toLowerCase()}${name.slice(1)}InputEmbedAdapter`,
              ],
              ...(owner.suffix === '-react'
                ? {
                    symbolPairs: owner.symbols
                      .filter(symbol => !symbol.endsWith('Props'))
                      .map(symbol => [symbol, `${symbol}Props`] as const),
                  }
                : {}),
            },
          ],
        };
        sections.push(embedApiReferenceMdx(await createStandardApiReferenceMdx(config, lang)));
      }

      writeReferenceFile(
        path.resolve(directory, `generated.${lang}.mdx`),
        `{/* Generated by pnpm generate:api-reference. Do not edit manually. */}\n\n${sections.join('\n\n')}\n`,
        'utf8',
      );
    }
  }
};
