import type { Vector2 } from '@retikz/math';

import type {
  CoordinateFrame,
  InputMarkInstance,
  MarkAdjustmentTarget,
  MarkChannels,
  PlotFieldCollector,
} from '../../contract';
import type { IRPlotMark } from '../../schemas';
import type { DimensionRole } from '../../shared';

/** 逐点域留白的独立观测目标 */
export type DomainPaddingTarget = {
  /** 与 placement target 一致的稳定身份；启用位置调整时必填 */
  key?: string;
  /** 按 coordinate roles 排列的位置值 */
  values: ReadonlyArray<unknown>;
  /** 各角色方向上的尺寸半径，单位为屏幕输出单位 */
  extent: ReadonlyArray<number>;
  /** 屏幕空间固定偏移 `[dx, dy]`；提供时按各角色边界法向分别折算两端外延 */
  screenOffset?: Readonly<Vector2>;
};

/** 图元提供已完成尺寸映射、尚未执行位置映射的观测目标，供位置定义域留白测量消费 */
export type MarkDomainPaddingCapability<T> = (
  mark: T,
  instances: InputMarkInstance,
  roles: ReadonlyArray<DimensionRole>,
  channels: MarkChannels,
) => Array<DomainPaddingTarget>;

/** 内置图元对应的 Core IR 宿主类型 */
export type MarkCoreHost = 'node' | 'path';

/** 内置图元的纯领域行为定义，承载字段收集与几何能力（Core IR 下沉归 `pipeline/mark`） */
export type MarkDefinition<T extends IRPlotMark = IRPlotMark> = {
  /** 收集该 mark 额外引用的用户源字段；通用 encoding / label 字段由 data 层统一处理 */
  collectFields?: (mark: T, fields: PlotFieldCollector) => void;
  /** 该 mark 下沉到的 Core IR 宿主类型（决定图元与附属标签可消费的通道投递面） */
  host: MarkCoreHost;
  /** 是否支持消费坐标系单元投影与单元投影伴生通道（如 `interval`） */
  supportsCellProjection?: boolean;
  /** 可选 Mark Placement 能力；只有显式声明的 Mark 才能消费 `placement` */
  placement?: {
    /** 按稳定顺序枚举可调整的位置目标 */
    targets: (mark: T, instances: InputMarkInstance, frame: CoordinateFrame) => Array<MarkAdjustmentTarget>;
    /** 目标沿指定屏幕单位法向的 glyph extent；无法证明时返回 undefined */
    normalExtent?: (
      mark: T,
      target: MarkAdjustmentTarget,
      unitNormal: Readonly<Vector2>,
      channels: MarkChannels,
    ) => number | undefined;
  };
  /** 逐点域留白目标，与 placement 及 renderer 无关 */
  domainPadding?: MarkDomainPaddingCapability<T>;
};

/** registry 内部存放异构 mark 子类型定义的宽类型；调用前按 type 取出，行为函数入参以 never 防误调 */
export type AnyMarkDefinition = {
  /** 注册后按具体 operation 调用的域留白能力 */
  domainPadding?: MarkDomainPaddingCapability<never>;
  /** 内部宽类型占位；按 type 取出后调用方已知具体 mark */
  collectFields?: (mark: never, fields: PlotFieldCollector) => void;
  /** 该 mark 下沉到的 Core IR 宿主类型 */
  host: MarkCoreHost;
  /** 是否支持消费坐标系单元投影与单元投影伴生通道 */
  supportsCellProjection?: boolean;
  /** 内部宽类型占位；语义同 MarkDefinition.placement */
  placement?: {
    /** 从有效数据行提取具有稳定键和角色值的待定位目标 */
    targets: (mark: never, instances: InputMarkInstance, frame: CoordinateFrame) => Array<MarkAdjustmentTarget>;
    /** 计算目标沿给定单位法向的视觉外延，无法确定时返回 undefined */
    normalExtent?: (
      mark: never,
      target: MarkAdjustmentTarget,
      unitNormal: Readonly<Vector2>,
      channels: MarkChannels,
    ) => number | undefined;
  };
};
