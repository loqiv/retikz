import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IREllipse } from '@retikz/standard/shape';
import { StandardShapeType, ellipseProvider, createEllipse } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建椭圆或局部椭圆弧的输入配置
 * @description 基于 `IREllipse` 保留全部互斥几何分支并省略固定的 `namespace` 与 `type` 字段，支持路径箭头 `arrow` 简写，且在中心定位分支为 `center` 开放目标简写，供 `ellipse` 与 `ellipseInputEmbedAdapter` 使用
 */
export type EllipseOptions = ShapeOptions<IREllipse>;

/**
 * 椭圆在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段展开目标坐标与箭头简写，将输入转为标准椭圆复合节点并自动附带椭圆编译所需的依赖提供器
 */
export const ellipseInputEmbedAdapter: InputEmbedAdapter<EllipseOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Ellipse}`,
  lower: props => ({
    node: createEllipse(normalizeShapeInput<IREllipse>(props)),
    providerDependencies: { roots: [ellipseProvider.key], providers: [ellipseProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的椭圆或局部椭圆弧图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 椭圆的几何、角度、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的椭圆嵌入对象
 */
export const ellipse = (options: EllipseOptions): InputEmbed<EllipseOptions> =>
  embed({
    adapter: ellipseInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
