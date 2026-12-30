import { LANE_NAMESPACE, LaneType } from '@retikz/lane';
import type { BranchDiagramDefinitionOptions } from '@retikz/lane/branch';
import { createBranchDiagramProviderContribution } from '@retikz/lane/branch';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { createLaneInputAdapter, sharedLaneDefinitionKeys } from '../_lane';
import type { InputBranchDiagram } from './normalize';
import { normalizeBranchDiagram } from './normalize';

/** Branch 扩展定义的完整字段清单 */
const branchDiagramDefinitionKeys = {
  ...sharedLaneDefinitionKeys,
  branchLayouts: true,
  defaultBranchLayout: true,
} as const;

/** Branch 分支图嵌入节点的稳定标识 */
export const BRANCH_DIAGRAM_EMBED_KIND = `${LANE_NAMESPACE}.${LaneType.Branch}` as const;

/** `branchDiagram()` 接收的分支图配置项，包含分支图数据与自定义扩展定义 */
export type BranchDiagramOptions = InputBranchDiagram & BranchDiagramDefinitionOptions;

/** 将 Vanilla 分支图嵌入节点转换为分支图 IR 并声明依赖提供者的适配器 */
export const branchDiagramInputEmbedAdapter: InputEmbedAdapter<BranchDiagramOptions> = createLaneInputAdapter<
  InputBranchDiagram,
  BranchDiagramDefinitionOptions
>(
  BRANCH_DIAGRAM_EMBED_KIND,
  branchDiagramDefinitionKeys,
  normalizeBranchDiagram,
  createBranchDiagramProviderContribution,
);

/**
 * 创建 Branch 分支图嵌入节点，用于嵌入 Vanilla 场景中
 * @param options 分支图节点、分支路径、展示外框及可选扩展定义
 * @returns 可供 Vanilla 场景消费的嵌入节点
 */
export const branchDiagram = (options: BranchDiagramOptions): InputEmbed<BranchDiagramOptions> =>
  embed({
    adapter: branchDiagramInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
