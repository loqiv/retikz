import { defineComposite } from '@retikz/core';
import type { CoreDependencyProvider, CoreProviderContribution, IRChild } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { mergeDefinedProperties } from '@retikz/foundation';
import { flexLayoutProvider, gridLayoutProvider } from '@retikz/layout';

import { STANDARD_NAMESPACE } from '../_shared';
import { surfaceProvider } from '../presentation';
import { createBlockBuilders } from './builders';
import { StandardBlockType } from './constants';
import { blockFieldShapeProvider } from './field-shape';
import { prepareBlock, layoutBlock, composeBlock } from './pipeline';
import type { BlockLayoutOutput, BlockStructure } from './pipeline';
import { BlockPartSchema } from './schema';
import type { BlockPart, InputBlockTextConfig, IRBlock } from './schema';

/** 递归移除文本配置及其嵌套样式、字体和布局对象中值为 `undefined` 的字段 */
const sparseText = <TText extends InputBlockTextConfig>(input: TText): TText => {
  const text = mergeDefinedProperties([input]) as TText;
  if (text.style) {
    text.style = mergeDefinedProperties([text.style]);
    if (text.style.font) text.style.font = mergeDefinedProperties([text.style.font]);
  }
  if (text.layout) text.layout = mergeDefinedProperties([text.layout]);

  return text;
};

/**
 * 为 Block 结构部件补齐 `namespace: 'standard'`，并移除顶层及嵌套文本配置中值为 `undefined` 的可选字段，产出可序列化的 IR 节点
 * @param part 不含命名空间的 Block 结构部件配置
 * @returns 带 `'standard'` 命名空间的规范化 Block IR 对象
 */
export const createBlockPart = (part: BlockPart<IRChild>): IRBlock => {
  // 嵌套复合组件的公开输入必须可序列化为 JSON，显式传入 undefined 与省略可选字段等价
  const source = mergeDefinedProperties<BlockPart<IRChild>>([part]) as BlockPart<IRChild>;
  if (source.type === StandardBlockType.BlockTitle || source.type === StandardBlockType.BlockDescription)
    return { ...sparseText(source), namespace: STANDARD_NAMESPACE };

  if (source.type === StandardBlockType.BlockField) {
    if (typeof source.label === 'object') source.label = sparseText(source.label);
    if (typeof source.value === 'object') source.value = sparseText(source.value);
  }

  return { ...source, namespace: STANDARD_NAMESPACE };
};

/** 全部 Block 结构部件（外壳、头部、内容区、底部、分区、字段行、主标题与辅助说明）对应的 Core 复合组件定义列表 */
export const blockDefinitions = BlockPartSchema.options.map(schema =>
  defineComposite<typeof STANDARD_NAMESPACE, IRBlock['type'], IRBlock, BlockStructure, BlockLayoutOutput>({
    namespace: STANDARD_NAMESPACE,
    type: schema.shape.type.value,
    schema,
    prepare: prepareBlock,
    layout: layoutBlock,
    compose: composeBlock,
  }),
);

/** Block 部件的直接呈现依赖，按从外框到布局的顺序排列 */
export const blockPresentationProviders = [surfaceProvider, flexLayoutProvider, gridLayoutProvider] as const;

/** Block 部件家族的 Core 依赖提供者列表，包含字段锚点形状提供者及全部 Block 复合组件提供者 */
export const blockProviders: Array<CoreDependencyProvider> = [
  blockFieldShapeProvider,
  ...blockDefinitions.map((definition): CoreDependencyProvider => ({
    key: { capability: 'composite', namespace: definition.namespace, type: definition.type },
    dependencies: [
      ...blockPresentationProviders.map(provider => provider.key),
      ...(definition.type === StandardBlockType.BlockField ? [blockFieldShapeProvider.key] : []),
    ],
    makeDefinition: () => definition,
  })),
];

/** Block 部件家族的完整 Core 能力贡献，包含全部 Block 部件、表面、弹性/网格布局与路径裁剪提供者 */
export const blockProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze(blockProviders.map(provider => provider.key)),
  providers: Object.freeze([...blockProviders, ...blockPresentationProviders, pathClipProvider]),
});

const blockBuilders = createBlockBuilders(createBlockPart);

/** 创建卡片外壳 `block` 节点，按声明顺序纵向堆叠子项并为头部前后缀提供主题强调色 */
export const createBlock = blockBuilders.block;

/** 创建卡片头部区域 `blockHeader` 节点，横向排布可选前置装饰、中间纵向内容栈与可选后置装饰 */
export const createBlockHeader = blockBuilders.blockHeader;

/** 创建卡片主标题 `blockTitle` 节点，默认采用 14px、字重 600 与单行省略样式 */
export const createBlockTitle = blockBuilders.blockTitle;

/** 创建卡片辅助说明 `blockDescription` 节点，默认采用小字号、淡化透明度并支持自动换行 */
export const createBlockDescription = blockBuilders.blockDescription;

/** 创建卡片主体内容区 `blockContent` 节点，按声明顺序纵向堆叠分区及其他图形 */
export const createBlockContent = blockBuilders.blockContent;

/** 创建卡片底部区域 `blockFooter` 节点，默认横向排列并靠末端对齐 */
export const createBlockFooter = blockBuilders.blockFooter;

/** 创建卡片内容分区 `blockSection` 节点，支持可选标题、行内摘要、底部附注与默认字段排版 */
export const createBlockSection = blockBuilders.blockSection;

/** 创建键值字段行 `blockField` 节点，支持双列或上下堆叠排布，并在具名时提供首行 `in`/`out` 连线锚点 */
export const createBlockField = blockBuilders.blockField;

/** 创建默认标题为 `'Input'` 的输入分区 `blockSection` 节点 */
export const createBlockInputSection = blockBuilders.blockInputSection;

/** 创建默认标题为 `'Output'` 的输出分区 `blockSection` 节点 */
export const createBlockOutputSection = blockBuilders.blockOutputSection;

/** 创建默认标题为 `'Logic'` 的逻辑分区 `blockSection` 节点 */
export const createBlockLogicSection = blockBuilders.blockLogicSection;

/** 创建默认标题为 `'Constructor'` 且字段默认纵向堆叠（`fieldDirection: 'column'`）的构造函数分区节点 */
export const createBlockConstructorSection = blockBuilders.blockConstructorSection;

/** 创建默认标题为 `'Method'` 且字段默认纵向堆叠（`fieldDirection: 'column'`）的方法分区节点 */
export const createBlockMethodSection = blockBuilders.blockMethodSection;

/** 创建默认标题为 `'Property'` 的属性分区 `blockSection` 节点 */
export const createBlockPropertySection = blockBuilders.blockPropertySection;
