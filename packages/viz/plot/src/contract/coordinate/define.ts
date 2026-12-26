import type { PathCommand, TextBlockMeasurer } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import { pickDefined } from '@retikz/foundation';
import type { BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';
import type { ZodType } from 'zod';

import type { IRPlotAxisGuide, IRPlotCoordinateOperation } from '../../schemas';
import type { DimensionRole } from '../../shared';
import type { AnyChannelDefinition } from '../channel';
import type {
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateGridProjectionContext,
  CoordinateGuideCapability,
  InputAxisLayout,
} from '../guide';
import type { PositionScale, PositionScaleContinuity, TickSet } from '../scale';
import type { CoordinateDomainPaddingCapability } from './domain-padding';
import type { CoordinateFrame } from './types';

const COORDINATE_FRAME_OPTION_KEYS = [
  'supportsPlotArea',
  'plotAreaGeometry',
  'supportsClosedPath',
  'defaultPathClosed',
  'supportsAxisMonotoneCurve',
  'supportsCellProjection',
  'supportsSegmentProjection',
  'roleScales',
  'mapRoles',
  'projectMappedRoles',
  'adjustmentBoundary',
  'tangentAt',
  'projectSegment',
  'projectPolyline',
  'projectCell',
] as const satisfies ReadonlyArray<keyof CoordinateFrame>;

/** 坐标系声明单个位置角色的领域语义策略（供基线收集、自动留白与初始范围推导消费） */
export type CoordinateRolePolicy = Readonly<{
  /** 是否将闭合路径基线（如 area baseline / stack baseline）纳入该角色定义域并执行基线比例尺兼容校验 */
  includePathBaseline?: boolean;
  /** 该角色是否沿屏幕正交轴展开（`'x'` 或 `'y'`）；省略表示非笛卡尔屏幕轴（如极坐标角度或半径） */
  screenAxis?: 'x' | 'y';
  /** 该角色无显式 `range` 时逻辑输出范围的默认单调方向（省略默认为 `'increasing'`） */
  rangeDirection?: 'increasing' | 'decreasing';
}>;

/**
 * 坐标系第一段几何布局产物基类型
 * @description 坐标系可在此基础上扩展专属几何状态（如极坐标 `center`/`outerRadius`、一维轴 `origin`/`angle`）并通过泛型 `TLayout` 类型安全地透传给 `createFrame` 与 `guides`
 */
export type CoordinateLayout = Readonly<{
  /** 当前坐标系计算出的绘图区矩形 */
  plotArea: BoundsRect;
  /** 各位置角色的逻辑布局输出范围（未应用比例尺 `reverse` 与外部 `roleRangeOverrides`） */
  ranges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
}>;

/** 坐标系第一段几何布局回调 `layout` 接收的只读上下文 */
export type CoordinateLayoutContext = Readonly<{
  /** 画布逻辑尺寸 */
  size: Readonly<{ width: number; height: number }>;
  /** guide / label 使用的基础字号 */
  fontSize: number;
  /** 用户传入的边距覆盖；坐标系按自身留白语义独立消费 */
  margin?: Partial<BoundsInsets>;
  /** 合并图例、布局装饰与外层轴溢出收敛后的四边预留 */
  reserve: BoundsInsets;
  /** overlay / shared track 共享的目标 `plotArea` 覆盖 */
  plotAreaOverride?: BoundsRect;
  /** 预建好的各角色比例尺与连续性信息（`initialRanges` 返回 `null` 的延迟角色此时省略） */
  roles: Readonly<
    Partial<Record<DimensionRole, Readonly<{ continuity: PositionScaleContinuity; scale: PositionScale }>>>
  >;
  /** 按当前预建比例尺预解析好的逐轴候选与可见刻度输入（无轴时为空数组，不额外触发 `ticks()`） */
  axes: ReadonlyArray<InputAxisLayout>;
  /** Core 无槽位文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
}>;

/** 坐标系第二段帧构造回调 `createFrame` 接收的只读上下文 */
export type CoordinateFrameContext = Readonly<{
  /** `layout` 产出的绘图区矩形 */
  plotArea: BoundsRect;
  /** 应用逻辑布局范围与 `roleRangeOverrides` 后的最终不可变只读位置比例尺 */
  scales: Readonly<Partial<Record<DimensionRole, PositionScale>>>;
  /** 应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向） */
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  /** 各角色位置比例尺的拓扑连续性 */
  continuities: Readonly<Partial<Record<DimensionRole, PositionScaleContinuity>>>;
  /** 按最终不可变比例尺刷新后的逐轴候选与可见刻度输入 */
  axes: ReadonlyArray<InputAxisLayout>;
  /** 由图元领域收集的按角色自定义刻度（如区间边界居中刻度） */
  collectedAxisTicksByRole: Readonly<Partial<Record<DimensionRole, TickSet>>>;
}>;

/**
 * 静态声明在 `CoordinateDefinition.guides` 上的坐标系引导定义
 * @template TOperation 坐标系操作配置类型
 * @template TLayout `layout` 产出的自定义布局状态类型
 */
export type CoordinateGuideDefinition<
  TOperation extends IRPlotCoordinateOperation = IRPlotCoordinateOperation,
  TLayout extends CoordinateLayout = CoordinateLayout,
> = Readonly<{
  /** 将坐标位置角色映射为轴/网格批量判重使用的规范角色名（如极坐标 `x -> angular`、`y -> radial`） */
  axisRoleName?: (role: DimensionRole) => string;
  /** 按当前坐标系布局状态与坐标帧计算各轴几何布局；须按 `context.axes` 原顺序返回等长数组 */
  layoutAxes?: (
    operation: TOperation,
    frame: CoordinateFrame,
    layout: TLayout,
    context: CoordinateAxisLayoutContext,
  ) => Array<CoordinateAxisLayout | null>;
  /** 将单条网格线投影为 Core `PathCommand`；设为 `null` 表示该坐标系显式不绘制网格 */
  projectGridLine?:
    | ((
        operation: TOperation,
        frame: CoordinateFrame,
        layout: TLayout,
        context: CoordinateGridProjectionContext,
      ) => ReadonlyArray<PathCommand> | null)
    | null;
}>;

/**
 * 坐标系解析结果
 * @description `frame` 提供纯空间投影能力，`plotArea` 供布局、裁切与定位器使用，`logicalRanges` 供分面/多视图补算轴与网格复用，可选 `guides` 提供已绑定的轴布局与网格曲线投影能力
 */
export type CoordinateResolution = {
  /** mark、位置调整与定位器共用的纯空间坐标帧 */
  frame: CoordinateFrame;
  /** 当前坐标系计算出的绘图区 */
  plotArea: BoundsRect;
  /** 应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向） */
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  /** 可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，二维满足 `canProjectSegment` 的坐标系自动启用默认正交网格投影 */
  guides?: CoordinateGuideCapability;
};

/** 外层轴溢出收敛轮次传给 `CoordinateDefinition.refineAxisReserve` 的上下文 */
export type CoordinateAxisReserveContext = Readonly<{
  /** 当前轮次已解析的纯空间坐标帧 */
  frame: CoordinateFrame;
  /** 当前轮次已解析的绘图区 */
  plotArea: BoundsRect;
  /** 当前轮次参与布局的坐标轴配置列表 */
  guides: ReadonlyArray<IRPlotAxisGuide>;
  /** 当前轮次计算出的坐标轴布局结果（与 `guides` 一一对应，空轴为 `null`） */
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>;
  /** 画布宽度 */
  width: number;
  /** 画布高度 */
  height: number;
}>;

/** 坐标 operation 中按位置角色索引的命名 scale binding */
export type CoordinateScaleNames = Readonly<Partial<Record<DimensionRole, string>>>;

/**
 * 坐标 Definition 的位置 scale binding 契约
 * @description read 把 operation 自有字段投影为统一 role；bind 将统一 role 写回 operation 自有字段。
 *   省略该契约时，Plot 默认读取和写入与 role 同名的 operation 字段
 * @template TCoordinateOperation 坐标系 schema 解析的操作类型，关联尺度绑定与坐标解析
 */
export type CoordinateScaleBinding<TCoordinateOperation extends IRPlotCoordinateOperation> = Readonly<{
  /** 从坐标 operation 读取按 role 命名的 scale */
  read: (operation: TCoordinateOperation) => CoordinateScaleNames;
  /** 将按 role 命名的 scale 写入坐标 operation，并保留其它配置 */
  bind: (source: IRPlotCoordinateOperation, scaleNames: CoordinateScaleNames) => IRPlotCoordinateOperation;
}>;

/** 坐标系对图元 `properties.projection` 声明的投影覆盖 Schema 契约 */
export type CoordinateProjectionSchemas = Readonly<{
  /** 校验 `projectCell` 类图元（如 `interval`）的 `properties.projection` */
  cell?: ZodType<JsonObject>;
  /** 校验 `projectSegment` / `projectPolyline` 类图元（如 `path` / `link`）的 `properties.projection` */
  segment?: ZodType<JsonObject>;
}>;

/**
 * 坐标系运行时定义（薄几何声明契约）
 * @description 仅声明位置角色策略、两段纯几何布局 `layout → createFrame` 与静态 `guides`；
 *   数据收集、比例尺推导、不可变范围重建、刻度解析与轴溢出收敛统一由 `resolve/coordinate` 编排
 * @template TCoordinateOperation 坐标系 schema 解析的操作类型
 * @template TLayout `layout` 返回并透传给 `createFrame` / `guides` 的布局状态类型
 * @template TType 坐标系注册键，默认取操作的 `type`
 */
export type CoordinateDefinition<
  TCoordinateOperation extends IRPlotCoordinateOperation = IRPlotCoordinateOperation,
  TLayout extends CoordinateLayout = CoordinateLayout,
  TType extends string = TCoordinateOperation['type'],
> = {
  /** 坐标系唯一注册键，须与 `schema` 声明的 `type` 字面量一致 */
  type: TType;
  /** 位置角色的输出空间边界度量能力 */
  domainPadding?: CoordinateDomainPaddingCapability;
  /** 完整 coordinate operation schema，其 `type` 字段须与定义一致 */
  schema: ZodType<TCoordinateOperation>;
  /** 该坐标系消费的定位角色序，用于 required-channel 与 guide-dimension 校验 */
  roles: ReadonlyArray<DimensionRole>;
  /** 各位置角色的基线归属、屏幕轴语义与默认范围方向声明（可静态声明或按操作动态计算） */
  rolePolicies?:
    | Partial<Record<DimensionRole, CoordinateRolePolicy>>
    | ((operation: TCoordinateOperation) => Partial<Record<DimensionRole, CoordinateRolePolicy>>);
  /** 预建阶段各角色的初始数值范围；对某角色返回 `null` 表示延迟至 `layout` 返回该角色范围后再建尺 */
  initialRanges?: (
    operation: TCoordinateOperation,
    size: Readonly<{ width: number; height: number }>,
  ) => Readonly<Partial<Record<DimensionRole, NumericRange | null>>>;
  /** operation 字段与统一位置 role 之间的可选 scale binding；默认使用 role 同名字段 */
  scaleBinding?: CoordinateScaleBinding<TCoordinateOperation>;
  /** 该坐标系接受的图元 `properties.projection` 校验 Schema（内置与自定义共用同一契约） */
  projectionSchemas?: CoordinateProjectionSchemas;
  /** 该坐标系伴生注册的扩展通道（经 `encodings.channels` 或 `label.channels` 绑定，仅在本坐标系下允许使用） */
  channels?: ReadonlyArray<AnyChannelDefinition>;
  /** 伴生单元投影通道名到 `projectCell` 投影参数键的映射表 */
  cellProjectionChannels?: Readonly<Record<string, string>>;
  /** 外层轴溢出收敛的最大轮数（提供时注册阶段即校验须为有限正整数）；仅在提供 `refineAxisReserve` 时生效，省略时默认 `3` */
  maxAxisReservePasses?: number;
  /** 根据当前轮次已布局的坐标轴计算还需追加的四边留白；返回 `null` 表示已收敛 */
  refineAxisReserve?: (operation: TCoordinateOperation, context: CoordinateAxisReserveContext) => BoundsInsets | null;
  /** 第一段纯几何布局：根据预建比例尺与逐轴刻度计算 `plotArea`、角色逻辑 `ranges` 与自定义布局状态 */
  layout: (operation: TCoordinateOperation, context: CoordinateLayoutContext) => TLayout;
  /** 第二段纯空间帧构造：基于最终不可变比例尺与 `layout` 状态构造 `CoordinateFrame` */
  createFrame: (operation: TCoordinateOperation, layout: TLayout, context: CoordinateFrameContext) => CoordinateFrame;
  /** 可选的静态空间引导几何定义；由 `resolve` 层绑定 `operation`/`frame`/`layout` 产出 `CoordinateGuideCapability` */
  guides?: CoordinateGuideDefinition<TCoordinateOperation, TLayout>;
};

/** 坐标定义参与位置比例尺名称读写时的最小结构契约 */
export type CoordinateScaleBindingDefinition = Pick<AnyCoordinateDefinition, 'roles' | 'scaleBinding'>;

/** `createCoordinateFrame` 的可选运行时能力配置 */
export type CoordinateFrameOptions = Pick<CoordinateFrame, (typeof COORDINATE_FRAME_OPTION_KEYS)[number]>;

/**
 * registry 内部使用的宽类型（同步擦除 `TOperation` 与 `TLayout` 逆变位）
 * @description registry 需要存放不同操作与布局泛型的 definition；取出后由具体 schema parse 与布局结果配对调用
 */
export type AnyCoordinateDefinition = Omit<
  CoordinateDefinition<IRPlotCoordinateOperation, CoordinateLayout>,
  | 'type'
  | 'rolePolicies'
  | 'initialRanges'
  | 'scaleBinding'
  | 'schema'
  | 'refineAxisReserve'
  | 'layout'
  | 'createFrame'
  | 'guides'
> & {
  /** 坐标系唯一注册键 */
  type: string;
  /** 不同 definition 的 schema 泛型不同，registry 只负责执行 parse */
  schema: ZodType;
  /** 泛型擦除后的角色策略声明 */
  rolePolicies?:
    | Partial<Record<DimensionRole, CoordinateRolePolicy>>
    | ((operation: never) => Partial<Record<DimensionRole, CoordinateRolePolicy>>);
  /** 泛型擦除后的预建初始范围声明 */
  initialRanges?: (
    operation: never,
    size: Readonly<{ width: number; height: number }>,
  ) => Readonly<Partial<Record<DimensionRole, NumericRange | null>>>;
  /** 泛型擦除后的可选 scale binding；调用前必须先由 schema 收窄 operation */
  scaleBinding?: CoordinateScaleBinding<never>;
  /** 泛型擦除后的可选轴溢出收敛回算钩子；调用前必须先用 `schema` 收窄 `operation` */
  refineAxisReserve?: (operation: never, context: CoordinateAxisReserveContext) => BoundsInsets | null;
  /** 泛型擦除后的第一段纯几何布局钩子 */
  layout: (operation: never, context: CoordinateLayoutContext) => CoordinateLayout;
  /** 泛型擦除后的第二段纯空间帧构造钩子 */
  createFrame: (operation: never, layout: never, context: CoordinateFrameContext) => CoordinateFrame;
  /** 泛型擦除后的静态引导几何定义 */
  guides?: CoordinateGuideDefinition<never, never>;
};

/**
 * 按 Definition 契约读取已精确解析的 coordinate operation 的位置 scale 名称
 * @param definition 坐标定义及其位置角色和可选绑定钩子
 * @param operation 已按该定义解析的坐标操作
 * @returns 当前定义角色上的具名比例尺绑定
 */
export const readCoordinateScaleNames = (
  definition: CoordinateScaleBindingDefinition,
  operation: IRPlotCoordinateOperation,
): CoordinateScaleNames => {
  const authoredScaleNames = definition.scaleBinding?.read(operation as never);
  const scaleNames: Partial<Record<DimensionRole, string>> = {};

  for (const role of definition.roles) {
    const scaleName = authoredScaleNames === undefined ? Reflect.get(operation, role) : authoredScaleNames[role];
    if (typeof scaleName === 'string') scaleNames[role] = scaleName;
  }

  return scaleNames;
};

/**
 * 按 Definition 契约把位置 scale 名称写回 coordinate operation
 * @description 消费原始 Source operation；自定义 hook 与默认同名字段路径直接返回类型化绑定结果，不重复解析
 * @param definition 坐标定义及其位置角色和可选绑定钩子
 * @param operation 尚未应用字段转换的 Source 坐标操作
 * @param scaleNames 待写入的位置角色与比例尺名称
 * @returns 保留其它配置并写入适用绑定的坐标操作
 */
export const bindCoordinateScaleNames = (
  definition: CoordinateScaleBindingDefinition,
  operation: IRPlotCoordinateOperation,
  scaleNames: CoordinateScaleNames,
): IRPlotCoordinateOperation => {
  const applicableScaleNames: Partial<Record<DimensionRole, string>> = {};

  for (const role of definition.roles) {
    const scaleName = scaleNames[role];
    if (scaleName !== undefined) applicableScaleNames[role] = scaleName;
  }

  const candidate =
    definition.scaleBinding === undefined
      ? { ...operation, ...applicableScaleNames }
      : definition.scaleBinding.bind(operation, applicableScaleNames);

  return candidate;
};

/**
 * 定义一个坐标系 definition（自动推导操作类型与 `layout` 几何状态类型 `TLayout`）
 * @template TType 从定义的 `type` 推断的注册键，约束坐标操作的判别值
 * @template TOperation 坐标系 schema 解析的操作类型
 * @template TLayout `layout` 返回并透传给 `createFrame` 与 `guides` 的自定义布局状态类型
 * @param definition 坐标配置 Schema、位置角色、两段纯几何布局与可选引导定义
 * @returns 原样返回传入的定义对象
 */
export const defineCoordinate = <
  const TType extends string,
  TOperation extends IRPlotCoordinateOperation & { type: NoInfer<TType> },
  TLayout extends CoordinateLayout = CoordinateLayout,
>(
  definition: CoordinateDefinition<TOperation, TLayout, TType>,
): CoordinateDefinition<TOperation, TLayout, TType> => definition;

/**
 * 创建运行时坐标帧
 * @description 保留注册的真实 `type`，按 `options` 挂载可选空间投影能力；提供 `projectMappedRoles` 时自动获得任意维度默认曲线与二维默认单元采样兜底（可显式设为 `false` 关闭），其余未声明能力保持不可用并由消费方显式报错
 * @param type 已注册的坐标类型名称
 * @param roles 投影函数接收的位置角色顺序
 * @param projectRoles 原始角色值到屏幕位置的投影函数
 * @param options 可选的坐标帧空间能力配置，详见 `CoordinateFrameOptions`
 * @returns 供图元、引导几何、位置调整与定位器共用的纯空间坐标帧
 */
export const createCoordinateFrame = (
  type: string,
  roles: ReadonlyArray<DimensionRole>,
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null,
  options?: CoordinateFrameOptions,
): CoordinateFrame => ({
  type,
  roles,
  projectRoles,
  ...(options === undefined ? {} : pickDefined(options, COORDINATE_FRAME_OPTION_KEYS)),
});
