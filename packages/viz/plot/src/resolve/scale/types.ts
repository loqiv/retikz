import type { ScaleDefinition } from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type { CoordinateDomainPaddingExtents, PositionScale, PositionScalePolicy } from '../../contract';

/** 在参数空间中可由两端留白重建的位置映射 */
export type DomainPaddingScale = {
  /** 不钳位的基准域归一化映射，非法值返回 NaN */
  normalize: (value: unknown) => number;
  /** 输出位置到归一化参数；省略表示对 range 仿射，径向面积映射使用平方参数 */
  parameter?: (position: number, range: NumericRange) => number;
  /** 两端留白以归一化参数空间的比例表示，创建最终位置 scale */
  createScale: (padding: CoordinateDomainPaddingExtents, range: NumericRange) => PositionScale;
};

/** Scale 解析所需的注册表与位置策略上下文 */
export type ScaleResolveContext = {
  /** 自定义数学映射在位置坐标轴上的消费策略（按比例尺类型名称索引） */
  positionScalePolicies?: Readonly<Record<string, PositionScalePolicy>>;
  /** 当前 lowering 使用的完整 scale registry */
  registry: ReadonlyMap<string, ScaleDefinition>;
};
