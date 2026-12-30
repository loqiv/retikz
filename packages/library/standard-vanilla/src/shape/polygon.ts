import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IRPolygon } from '@retikz/standard/shape';
import { StandardShapeType, polygonProvider, createPolygon } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建正多边形的输入配置
 * @description 基于 `IRPolygon` 保留按外接圆半径或边长描述尺寸的互斥分支并省略固定的 `namespace` 与 `type` 字段，保留中心字面坐标约束并支持路径箭头 `arrow` 简写，供 `polygon` 与 `polygonInputEmbedAdapter` 使用
 */
export type PolygonOptions = ShapeOptions<IRPolygon>;

/**
 * 正多边形在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段归一化中心坐标与路径箭头简写，将输入转为标准正多边形复合节点并自动附带正多边形编译所需的依赖提供器
 */
export const polygonInputEmbedAdapter: InputEmbedAdapter<PolygonOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Polygon}`,
  lower: props => ({
    node: createPolygon(normalizeShapeInput<IRPolygon>(props)),
    providerDependencies: { roots: [polygonProvider.key], providers: [polygonProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的正多边形图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 正多边形的中心坐标、边数、尺寸、朝向、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的正多边形嵌入对象
 */
export const polygon = (options: PolygonOptions): InputEmbed<PolygonOptions> =>
  embed({
    adapter: polygonInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
