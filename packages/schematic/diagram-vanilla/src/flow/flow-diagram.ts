import { DIAGRAM_NAMESPACE, DiagramType } from '@retikz/diagram';
import type { FlowDiagramDefinitionOptions } from '@retikz/diagram/flow';
import { createFlowDiagramProviderContribution } from '@retikz/diagram/flow';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { createDiagramInputAdapter, sharedDiagramDefinitionKeys } from '../_diagram/adapter';
import type { InputFlowDiagram } from './normalize';
import { normalizeFlowDiagram } from './normalize';

/** Flow 扩展定义的完整字段清单 */
const flowDiagramDefinitionKeys = {
  ...sharedDiagramDefinitionKeys,
  flowThemeDefinitions: true,
  flowLayouts: true,
  defaultFlowLayout: true,
} as const;

/** Flow 流程图嵌入节点的稳定标识 */
export const flowDiagramEmbedKind = `${DIAGRAM_NAMESPACE}.${DiagramType.Flow}` as const;

/** `flowDiagram()` 接收的流程图配置项，包含流程图数据与自定义扩展定义 */
export type FlowDiagramOptions = InputFlowDiagram & FlowDiagramDefinitionOptions;

/** 将 Vanilla 流程图嵌入节点转换为流程图 IR 并声明依赖提供者的适配器 */
export const flowDiagramInputEmbedAdapter: InputEmbedAdapter<FlowDiagramOptions> = createDiagramInputAdapter<
  InputFlowDiagram,
  FlowDiagramDefinitionOptions
>(flowDiagramEmbedKind, flowDiagramDefinitionKeys, normalizeFlowDiagram, createFlowDiagramProviderContribution);

/**
 * 创建 Flow 流程图嵌入节点，用于嵌入 Vanilla 场景中
 * @param input 流程图元素目录、关系、展示外框及可选扩展定义
 * @returns 可供 Vanilla 场景消费的嵌入节点
 */
export const flowDiagram = (input: FlowDiagramOptions): InputEmbed<FlowDiagramOptions> =>
  embed({
    adapter: flowDiagramInputEmbedAdapter,
    ...(input.id === undefined ? {} : { id: input.id }),
    props: input,
  });
