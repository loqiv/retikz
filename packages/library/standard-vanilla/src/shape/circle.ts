import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IRCircle } from '@retikz/standard/shape';
import { StandardShapeType, circleProvider, createCircle } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建圆形或局部圆弧的输入配置
 * @description 基于 `IRCircle` 保留全部互斥几何分支并省略固定的 `namespace` 与 `type` 字段，支持路径箭头 `arrow` 简写，且在圆心定位分支为 `center` 开放目标简写，供 `circle` 与 `circleInputEmbedAdapter` 使用
 */
export type CircleOptions = ShapeOptions<IRCircle>;

/**
 * 圆形在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段展开目标坐标与箭头简写，将输入转为标准圆形复合节点并自动附带圆形编译所需的依赖提供器
 */
export const circleInputEmbedAdapter: InputEmbedAdapter<CircleOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Circle}`,
  lower: props => ({
    node: createCircle(normalizeShapeInput<IRCircle>(props)),
    providerDependencies: { roots: [circleProvider.key], providers: [circleProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的圆形或局部圆弧图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 圆形的几何、角度、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的圆形嵌入对象
 */
export const circle = (options: CircleOptions): InputEmbed<CircleOptions> =>
  embed({
    adapter: circleInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
