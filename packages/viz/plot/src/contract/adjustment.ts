import type { Position } from '@retikz/math';
import type { ZodType } from 'zod';

import type { IRPlotPositionAdjustmentOperation } from '../schemas';
import type { DimensionRole } from '../shared';
import type { MarkChannels, MarkInstance } from './mark';
import type { MappedRoleValue, PositionScale } from './scale';

/** Mark 暴露给位置调整管线的稳定目标 */
export type MarkAdjustmentTarget = {
  /** 同一 Mark operation 内唯一且确定的目标键 */
  key: string;
  /** 目标对应的有效数据行 */
  instance: MarkInstance;
  /** 按规范角色顺序（`x → y → z`）排列的原始角色值 */
  roleValues: ReadonlyArray<unknown>;
};

/** 已完成 position scale 映射的位置调整目标 */
export type MappedMarkAdjustmentTarget = MarkAdjustmentTarget & {
  /** 按规范角色顺序（`x → y → z`）排列的映射值；原始角色无效时为 null */
  mappedValues: ReadonlyArray<MappedRoleValue> | null;
};

/** 已完成 coordinate projection 的位置调整目标 */
export type ProjectedMarkAdjustmentTarget = MappedMarkAdjustmentTarget & {
  /** 最终屏幕位置；映射或投影无效时为 null */
  position: Position | null;
};

/** 位置调整绑定期仅接收稳定拓扑上下文 */
export type PositionAdjustmentBindContext = Readonly<{
  /** 当前坐标系声明的位置角色顺序 */
  roles: ReadonlyArray<DimensionRole>;
}>;

/** 角色空间位置调整的包络测量上下文（含当轮动态比例尺） */
export type RoleAdjustmentMeasureContext = Readonly<{
  /** 映射值数组采用的位置角色顺序 */
  roles: ReadonlyArray<DimensionRole>;
  /** 当轮各位置角色绑定的有效只读尺度 */
  roleScales: Readonly<Partial<Record<DimensionRole, PositionScale>>>;
  /** 包含原始角色映射结果的待测量目标 */
  targets: ReadonlyArray<MappedMarkAdjustmentTarget>;
  /** 当前绘图区宽度 */
  width: number;
  /** 当前绘图区高度 */
  height: number;
}>;

/** 角色空间位置调整的执行上下文（含当轮动态比例尺与前序串行输出目标） */
export type RoleAdjustmentExecutionContext = RoleAdjustmentMeasureContext;

/** 屏幕空间位置调整的执行上下文 */
export type ScreenAdjustmentExecutionContext = Readonly<{
  /** 数据目标采用的位置角色顺序 */
  roles: ReadonlyArray<DimensionRole>;
  /** 包含屏幕投影位置的待调整目标 */
  targets: ReadonlyArray<ProjectedMarkAdjustmentTarget>;
  /** 供调整算法查询视觉尺寸等信息的通道集合 */
  channels: MarkChannels;
  /** 当前绘图区宽度 */
  width: number;
  /** 当前绘图区高度 */
  height: number;
}>;

/** role-space adjust 返回的单个目标 */
export type RolePositionAdjustmentResultTarget = {
  /** 与输入目标对应的稳定键 */
  key: string;
  /** 按角色顺序排列的调整后映射值；无有效位置时为 null */
  mappedValues: ReadonlyArray<MappedRoleValue> | null;
};

/** screen-space adjust 返回的单个目标 */
export type ScreenPositionAdjustmentResultTarget = {
  /** 与输入目标对应的稳定键 */
  key: string;
  /** 调整后的屏幕坐标；无有效位置时为 null */
  position: Position | null;
};

/** role-space adjustment 的保守偏移包络 */
export type RolePositionAdjustmentEnvelope = {
  /** 标识包络使用尺度输出后的角色坐标 */
  space: 'role';
  /** 各角色向数值两侧可能产生的最大偏移 */
  byRole: Partial<
    Record<
      DimensionRole,
      {
        /** 向角色数值减小一侧的最大偏移量 */
        lower: number;
        /** 向角色数值增大一侧的最大偏移量 */
        upper: number;
      }
    >
  >;
};

/** 绑定后的角色空间位置调整句柄；提供 `measure` 即声明参与 containment 收敛 */
export type BoundRolePositionAdjustment = Readonly<{
  /** 测量当轮角色坐标中调整可能产生的保守偏移范围；省略表示不参与 containment */
  measure?: (context: RoleAdjustmentMeasureContext) => RolePositionAdjustmentEnvelope;
  /** 计算目标的最终角色映射值，并按稳定键返回 */
  adjust: (context: RoleAdjustmentExecutionContext) => ReadonlyArray<RolePositionAdjustmentResultTarget>;
}>;

/** 绑定后的屏幕空间位置调整句柄 */
export type BoundScreenPositionAdjustment = Readonly<{
  /** 计算目标的最终屏幕位置，并按稳定键返回 */
  adjust: (context: ScreenAdjustmentExecutionContext) => ReadonlyArray<ScreenPositionAdjustmentResultTarget>;
}>;

/**
 * 在角色坐标空间调整位置的能力定义
 * @template TOperation schema 校验后用于绑定角色空间调整的操作类型
 * @template TKind 位置调整注册键，默认取操作的 `kind`
 */
export type RolePositionAdjustmentDefinition<
  TOperation extends IRPlotPositionAdjustmentOperation = IRPlotPositionAdjustmentOperation,
  TKind extends string = TOperation['kind'],
> = {
  /** 位置调整唯一注册键，须与 `schema` 声明的 `kind` 字面量一致 */
  kind: TKind;
  /** 将调整安排在尺度映射之后、坐标投影之前 */
  space: 'role';
  /** 解析调整操作的 schema，其 `kind` 字段须与定义一致 */
  schema: ZodType<TOperation>;
  /** 结合稳定角色拓扑绑定当前操作，返回可选 `measure` 与 `adjust` 执行句柄 */
  bind: (operation: TOperation, context: PositionAdjustmentBindContext) => BoundRolePositionAdjustment;
};

/**
 * 在屏幕坐标空间调整位置的能力定义
 * @template TOperation schema 校验后用于绑定屏幕空间调整的操作类型
 * @template TKind 位置调整注册键，默认取操作的 `kind`
 */
export type ScreenPositionAdjustmentDefinition<
  TOperation extends IRPlotPositionAdjustmentOperation = IRPlotPositionAdjustmentOperation,
  TKind extends string = TOperation['kind'],
> = {
  /** 位置调整唯一注册键，须与 `schema` 声明的 `kind` 字面量一致 */
  kind: TKind;
  /** 将调整安排在坐标投影之后、图元生成之前 */
  space: 'screen';
  /** 解析调整操作的 schema，其 `kind` 字段须与定义一致 */
  schema: ZodType<TOperation>;
  /** 结合稳定角色拓扑绑定当前操作，返回屏幕空间 `adjust` 执行句柄 */
  bind: (operation: TOperation, context: PositionAdjustmentBindContext) => BoundScreenPositionAdjustment;
};

/**
 * Runtime Position Adjustment Definition；不进入 Plot IR
 * @template TOperation 位移定义 schema 与绑定回调共享的操作类型
 * @template TKind 位置调整注册键，默认取操作的 `kind`
 */
export type PositionAdjustmentDefinition<
  TOperation extends IRPlotPositionAdjustmentOperation = IRPlotPositionAdjustmentOperation,
  TKind extends string = TOperation['kind'],
> = RolePositionAdjustmentDefinition<TOperation, TKind> | ScreenPositionAdjustmentDefinition<TOperation, TKind>;

/** Position Adjustment registry 内部宽类型 */
export type AnyPositionAdjustmentDefinition =
  | {
      /** 位置调整唯一注册键 */
      kind: string;
      /** 决定调整发生在角色映射后还是屏幕投影后 */
      space: 'role';
      /** 解析调整操作的 schema */
      schema: ZodType;
      /** 绑定角色空间位置调整句柄 */
      bind: (operation: never, context: PositionAdjustmentBindContext) => BoundRolePositionAdjustment;
    }
  | {
      /** 位置调整唯一注册键 */
      kind: string;
      /** 决定调整发生在角色映射后还是屏幕投影后 */
      space: 'screen';
      /** 解析调整操作的 schema */
      schema: ZodType;
      /** 绑定屏幕空间位置调整句柄 */
      bind: (operation: never, context: PositionAdjustmentBindContext) => BoundScreenPositionAdjustment;
    };

/** 一次位置调整执行的最终位置结果 */
export type MarkPositionResolution = {
  /** 包含角色值与最终屏幕位置的目标列表 */
  targets: ReadonlyArray<ProjectedMarkAdjustmentTarget>;
  /** 按稳定 target key 读取最终屏幕位置 */
  positionFor: (key: string) => Position | null;
  /** 按同一稳定 key 读取目标事实源，包含角色调整后的参数 */
  targetFor: (key: string) => ProjectedMarkAdjustmentTarget | undefined;
};

/**
 * 定义角色空间的位置调整能力
 * @template TKind 位置调整的唯一注册名称
 * @template TOperation 该空间的 schema 与绑定回调共同消费的操作类型
 * @param definition 角色空间位置调整定义
 * @returns 原样返回传入的角色空间位置调整定义
 */
export function definePositionAdjustment<
  const TKind extends string,
  TOperation extends IRPlotPositionAdjustmentOperation & { kind: NoInfer<TKind> },
>(definition: RolePositionAdjustmentDefinition<TOperation, TKind>): RolePositionAdjustmentDefinition<TOperation, TKind>;
/**
 * 定义屏幕空间的位置调整能力
 * @template TKind 位置调整的唯一注册名称
 * @template TOperation 该空间的 schema 与绑定回调共同消费的操作类型
 * @param definition 屏幕空间位置调整定义
 * @returns 原样返回传入的屏幕空间位置调整定义
 */
export function definePositionAdjustment<
  const TKind extends string,
  TOperation extends IRPlotPositionAdjustmentOperation & { kind: NoInfer<TKind> },
>(
  definition: ScreenPositionAdjustmentDefinition<TOperation, TKind>,
): ScreenPositionAdjustmentDefinition<TOperation, TKind>;
/** 定义角色空间或屏幕空间的位置调整能力 */
export function definePositionAdjustment(definition: PositionAdjustmentDefinition): PositionAdjustmentDefinition {
  return definition;
}
