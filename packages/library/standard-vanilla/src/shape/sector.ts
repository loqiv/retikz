import { STANDARD_NAMESPACE } from '@retikz/standard';
import type { IRSector } from '@retikz/standard/shape';
import { StandardShapeType, sectorProvider, createSector } from '@retikz/standard/shape';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import type { ShapeOptions } from './shared';
import { normalizeShapeInput } from './shared';

/**
 * 在 Vanilla 场景中创建实心扇形或环形扇区的输入配置
 * @description 基于 `IRSector` 保留圆形、椭圆及实心与环形分支并省略固定的 `namespace` 与 `type` 字段，支持路径箭头 `arrow` 简写，并在实心扇形分支为 `center` 开放目标简写（环形分支保留字面坐标约束），供 `sector` 与 `sectorInputEmbedAdapter` 使用
 */
export type SectorOptions = ShapeOptions<IRSector>;

/**
 * 扇形在 Vanilla 场景中的嵌入适配器
 * @description 在场景归一化阶段展开目标坐标与箭头简写，将输入转为标准扇形复合节点并自动附带扇形编译所需的依赖提供器
 */
export const sectorInputEmbedAdapter: InputEmbedAdapter<SectorOptions & { id?: string }> = {
  kind: `${STANDARD_NAMESPACE}.${StandardShapeType.Sector}`,
  lower: props => ({
    node: createSector(normalizeShapeInput<IRSector>(props)),
    providerDependencies: { roots: [sectorProvider.key], providers: [sectorProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的实心扇形或环形扇区图元
 * @description 若 `options.id` 已指定，会同时作为该嵌入对象与最终编译路径的标识
 * @param options 扇形的中心、内外半径、角度、样式及可选标识配置
 * @returns 可直接作为 Vanilla 场景子节点的扇形嵌入对象
 */
export const sector = (options: SectorOptions): InputEmbed<SectorOptions> =>
  embed({
    adapter: sectorInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
