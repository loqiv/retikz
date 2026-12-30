import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IRArc } from '@retikz/standard/shape';
import { StandardShapeType, arcProvider, createArc } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建圆弧或椭圆弧的输入配置
 * @description 基于 `IRArc` 省略固定的 `namespace` 与 `type` 字段，并为中心目标 `center` 与路径箭头 `arrow` 开放 Vanilla 简写，供 `arc` 与 `arcInputEmbedAdapter` 使用
 */
export type ArcOptions = ShapeOptions<IRArc>;

/**
 * 圆弧在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段展开目标坐标与箭头简写，将输入转为标准圆弧复合节点并自动附带圆弧编译所需的依赖提供器
 */
export const arcInputEmbedAdapter: InputEmbedAdapter<ArcOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Arc}`,
  lower: props => ({
    node: createArc(normalizeShapeInput<IRArc>(props)),
    providerDependencies: { roots: [arcProvider.key], providers: [arcProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的圆弧或椭圆弧图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 圆弧的中心目标、半径、角度、闭合方式、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的圆弧嵌入对象
 */
export const arc = (options: ArcOptions): InputEmbed<ArcOptions> =>
  embed({
    adapter: arcInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
