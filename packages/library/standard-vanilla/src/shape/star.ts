import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IRStar } from '@retikz/standard/shape';
import { StandardShapeType, starProvider, createStar } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建星形的输入配置
 * @description 基于 `IRStar` 保留按绝对内半径或内外半径比例描述内顶点的互斥分支并省略固定的 `namespace` 与 `type` 字段，保留中心字面坐标约束并支持路径箭头 `arrow` 简写，供 `star` 与 `starInputEmbedAdapter` 使用
 */
export type StarOptions = ShapeOptions<IRStar>;

/**
 * 星形在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段归一化中心坐标与路径箭头简写，将输入转为标准星形复合节点并自动附带星形编译所需的依赖提供器
 */
export const starInputEmbedAdapter: InputEmbedAdapter<StarOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Star}`,
  lower: props => ({
    node: createStar(normalizeShapeInput<IRStar>(props)),
    providerDependencies: { roots: [starProvider.key], providers: [starProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的星形图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 星形的中心坐标、外角顶点数、内外半径、朝向、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的星形嵌入对象
 */
export const star = (options: StarOptions): InputEmbed<StarOptions> =>
  embed({
    adapter: starInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
