import type { IRStrokeWidth } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { Vector2 } from '@retikz/math';

import type { CoordinateFrame, MarkAdjustmentTarget, MarkChannels, MarkInstance } from '../../contract';
import type { IRPlotMark } from '../../schemas';
import type { DimensionRole } from '../../shared';

/** 下沉、位置调整与域留白共同消费的实例来源 */
export type InputMarkInstance =
  | {
      /** 实例来源种类：独立无数据实例 */
      kind: 'single';
    }
  | {
      /** 实例来源种类：逐行数据实例集合 */
      kind: 'rows';
      /** 变换后的有效数据行列表 */
      rows: Array<DataRecord>;
    };

/** 将图元实例来源展开为稳定有序的实例列表；空行集返回空数组 */
export const expandMarkInstances = (input: InputMarkInstance): Array<MarkInstance> =>
  input.kind === 'single'
    ? [{ kind: 'single' }]
    : input.rows.map((row, transformedIndex) => ({ kind: 'row', row, transformedIndex }));

/** 取得图元声明内稳定的实例键；独立实例返回 `'single'`，行实例返回变换后行索引字符串 */
export const formatMarkInstanceKey = (instance: MarkInstance): string =>
  instance.kind === 'single' ? 'single' : String(instance.transformedIndex);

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

/** 内置图元的纯领域行为定义，承载几何与域留白能力（字段收集归 `resolve/mark`，编译与 Core IR 下沉分别归 `pipeline/compile/mark` 与 `pipeline/lower/mark`） */
export type MarkDefinition<T extends IRPlotMark = IRPlotMark> = {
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
      resolveStrokeWidth?: (value: IRStrokeWidth) => number,
    ) => number | undefined;
  };
  /** 逐点域留白目标，与 placement 及 renderer 无关 */
  domainPadding?: MarkDomainPaddingCapability<T>;
};

/** registry 内部存放异构 mark 子类型定义的宽类型；调用前按 type 取出，行为函数入参以 never 防误调 */
export type AnyMarkDefinition = {
  /** 注册后按具体 operation 调用的域留白能力 */
  domainPadding?: MarkDomainPaddingCapability<never>;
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
      resolveStrokeWidth?: (value: IRStrokeWidth) => number,
    ) => number | undefined;
  };
};
