import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IRRectangle } from '@retikz/standard/shape';
import { StandardShapeType, rectangleProvider, createRectangle } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建矩形或正方形的输入配置
 * @description 基于 `IRRectangle` 保留全部互斥几何分支并省略固定的 `namespace` 与 `type` 字段，支持路径箭头 `arrow` 简写，并在对角定位分支为 `corner1` 与 `corner2` 开放目标简写，供 `rectangle` 与 `rectangleInputEmbedAdapter` 使用
 */
export type RectangleOptions = ShapeOptions<IRRectangle>;

/**
 * 矩形在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段展开目标坐标与箭头简写，将输入转为标准矩形复合节点并自动附带矩形编译所需的依赖提供器
 */
export const rectangleInputEmbedAdapter: InputEmbedAdapter<RectangleOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Rectangle}`,
  lower: props => ({
    node: createRectangle(normalizeShapeInput<IRRectangle>(props)),
    providerDependencies: { roots: [rectangleProvider.key], providers: [rectangleProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的矩形或正方形图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 矩形的几何、圆角、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的矩形嵌入对象
 */
export const rectangle = (options: RectangleOptions): InputEmbed<RectangleOptions> =>
  embed({
    adapter: rectangleInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
