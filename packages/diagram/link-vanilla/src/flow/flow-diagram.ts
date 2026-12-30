import { LINK_NAMESPACE, LinkType } from '@retikz/link';
import type { FlowDiagramDefinitionOptions } from '@retikz/link/flow';
import { createFlowDiagramProviderContribution } from '@retikz/link/flow';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { createLinkInputAdapter, sharedLinkDefinitionKeys } from '../_link';
import type { InputFlowDiagram } from './normalize';
import { normalizeFlowDiagram } from './normalize';

/** Flow 扩展定义的完整字段清单 */
const flowDiagramDefinitionKeys = {
  ...sharedLinkDefinitionKeys,
  flowThemeDefinitions: true,
  flowLayouts: true,
  defaultFlowLayout: true,
} as const;

/** Flow 流程图嵌入节点的稳定标识 */
export const FLOW_DIAGRAM_EMBED_KIND = `${LINK_NAMESPACE}.${LinkType.Flow}` as const;

/** `flowDiagram()` 接收的流程图配置项，包含流程图数据与自定义扩展定义 */
export type FlowDiagramOptions = InputFlowDiagram & FlowDiagramDefinitionOptions;

/** 将 Vanilla 流程图嵌入节点转换为流程图 IR 并声明依赖提供者的适配器 */
export const flowDiagramInputEmbedAdapter: InputEmbedAdapter<FlowDiagramOptions> = createLinkInputAdapter<
  InputFlowDiagram,
  FlowDiagramDefinitionOptions
>(FLOW_DIAGRAM_EMBED_KIND, flowDiagramDefinitionKeys, normalizeFlowDiagram, createFlowDiagramProviderContribution);

/**
 * 创建 Flow 流程图嵌入节点，用于嵌入 Vanilla 场景中
 * @param options 流程图节点、分组、布局、边、展示外框及可选扩展定义
 * @returns 可供 Vanilla 场景消费的嵌入节点
 */
export const flowDiagram = (options: FlowDiagramOptions): InputEmbed<FlowDiagramOptions> =>
  embed({
    adapter: flowDiagramInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
