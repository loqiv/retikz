import type { ScaleDefinition } from '@retikz/data';

import type { PositionScalePolicy } from '../../contract';

/**
 * Scale 解析所需的 registry 与位置策略上下文
 * @description registry 由 pipeline 在 lowering 初始化阶段合并后注入；scale resolver 负责具体 definition lookup 和语义校验
 */
export type ScaleResolveContext = {
  /** 自定义数学映射在位置坐标轴上的消费策略（按比例尺类型名称索引） */
  positionScalePolicies?: Readonly<Record<string, PositionScalePolicy>>;
  /** 当前 lowering 使用的完整 scale registry */
  registry: ReadonlyMap<string, ScaleDefinition>;
};
