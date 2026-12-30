import type { InputGridConfig } from '@retikz/standard/presentation';
import { createGrid, gridProvider } from '@retikz/standard/presentation';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { STANDARD_GRID_EMBED_KIND } from '../constants';

/** Vanilla 网格工厂的选项，直接使用 Standard 的复合图元配置 */
export type GridOptions = InputGridConfig;

/**
 * 网格在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段将 `GridOptions` 转为网格复合节点，并自动附带网格编译能力所需的依赖提供器
 */
export const gridInputEmbedAdapter: InputEmbedAdapter<GridOptions> = {
  kind: STANDARD_GRID_EMBED_KIND,
  lower: props => ({
    node: createGrid(props),
    providerDependencies: { roots: [gridProvider.key], providers: [gridProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的网格图元
 * @description 返回的嵌入对象在场景归一化阶段通过 `gridInputEmbedAdapter` 下沉为网格复合节点；若 `options.id` 已指定，会同步作为该嵌入对象的标识
 * @param options 网格的边界范围、网格线、可选外框及作用域配置
 * @returns 可直接作为 Vanilla 场景子节点的网格嵌入对象
 */
export const grid = (options: GridOptions): InputEmbed<GridOptions> =>
  embed({
    adapter: gridInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
