import type { PathCommand, TextBlockMeasurer } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import { pickDefined } from '@retikz/foundation';
import type { BoundsInsets, BoundsRect, NumericRange } from '@retikz/math';
import type { ZodType } from 'zod';

import type { IRPlotCoordinateOperation } from '../../schemas';
import { DimensionRole } from '../../shared';
import type { AnyChannelDefinition } from '../channel';
import type { AxisGeometry, CoordinateAxisDescriptor, CoordinateAxisProjectionContext } from '../guide';
import type { MappedRoleValue, PositionScale, RoleRangeExtents, TickSet } from '../scale';
import type { CoordinateGridProjectionContext } from './guide';
import type { CoordinateFrame, CoordinateRoles, CoordinateRoleTuple } from './types';

const ROLES_1D: CoordinateRoleTuple = [DimensionRole.X];
const ROLES_2D: CoordinateRoleTuple = [DimensionRole.X, DimensionRole.Y];
const ROLES_3D: CoordinateRoleTuple = [DimensionRole.X, DimensionRole.Y, DimensionRole.Z];

const COORDINATE_FRAME_OPTION_KEYS = [
  'plotAreaGeometry',
  'projectSegment',
  'projectPolyline',
  'projectCell',
] as const satisfies ReadonlyArray<Exclude<keyof CoordinateFrameOptions, 'mapRoles' | 'projectPoint'>>;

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
  /** 坐标轴标题与刻度标签之间的固定间距 */
  labelGap?: number;
  /** 用户传入的边距覆盖；坐标系按自身留白语义独立消费 */
  margin?: Partial<BoundsInsets>;
  /** 合并图例与布局装饰后的四边预留 */
  reserve: BoundsInsets;
  /** overlay / shared track 共享的目标 `plotArea` 覆盖 */
  plotAreaOverride?: BoundsRect;
  /** 当前有效 Guide 跨度范围覆盖；省略表示无覆盖，供首段试算对齐轴线投影跨度与闭合拓扑 */
  roleRanges?: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  /** 声明了显式连续 `scale.range` 的固定范围角色列表；省略表示无固定范围角色，首段试算不重映射这些角色 */
  fixedRangeRoles?: ReadonlyArray<DimensionRole>;
  /** 预建好的各角色只读位置比例尺（`initialRanges` 返回 `null` 的延迟角色此时省略） */
  scales: Readonly<Partial<Record<DimensionRole, PositionScale>>>;
  /** 按当前预建比例尺预解析好的逐轴候选与可见刻度描述符（无轴时为空数组，不额外触发 `ticks()`） */
  axes: ReadonlyArray<CoordinateAxisDescriptor>;
  /** Core 无槽位文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
}>;

/** 坐标系第二段帧构造回调 `createFrame` 接收的只读上下文 */
export type CoordinateFrameContext = Readonly<{
  /** 应用逻辑布局范围与 `roleRangeOverrides` 后的最终不可变只读位置比例尺 */
  scales: Readonly<Partial<Record<DimensionRole, PositionScale>>>;
  /** 按最终不可变比例尺刷新后的逐轴候选与可见刻度描述符 */
  axes: ReadonlyArray<CoordinateAxisDescriptor>;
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
  /** 按当前布局与坐标帧投影单根轴，省略时使用通用曲轴投影，返回 null 跳过整根轴 */
  projectAxis?: (
    operation: TOperation,
    frame: CoordinateFrame,
    layout: TLayout,
    context: CoordinateAxisProjectionContext,
  ) => AxisGeometry | null;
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

/** 坐标 operation 中按位置角色索引的命名 scale binding */
export type CoordinateScaleNames = Readonly<Partial<Record<DimensionRole, string>>>;

/** 坐标系逐点留白度量回调的输入上下文 */
export type CoordinateDomainPaddingMeasureContext = {
  /** 当前坐标帧 */
  frame: CoordinateFrame;
  /** 当前测量角色 */
  role: DimensionRole;
  /** 按坐标角色顺序排列的最终映射位置 */
  mappedValues: ReadonlyArray<MappedRoleValue>;
  /** 当前角色上的图元外缘半径 */
  extent: number;
  /** 两端额外净空 */
  clearance: RoleRangeExtents;
};

/** Coordinate 提供各角色的绘图区边界度量 */
export type CoordinateDomainPaddingCapability = {
  /** 支持逐点留白的轴向角色 */
  roles: ReadonlyArray<DimensionRole>;
  /** 沿屏幕正交轴展开的角色到屏幕轴向（`'x'` 或 `'y'`）的映射；省略表示非笛卡尔屏幕轴，留白按各向同性半径估算 */
  screenAxes?: Partial<Record<DimensionRole, 'x' | 'y'>>;
  /** 将屏幕外缘及净空转成两端 role range 距离；循环角色返回 null，不制造接缝 */
  measure?: (context: CoordinateDomainPaddingMeasureContext) => RoleRangeExtents | null;
};

/** 坐标系对图元 `properties.projectionOptions` 与伴生单元投影通道的声明契约 */
export type CoordinateProjectionDefinition = Readonly<{
  /** 校验 `projectCell` 类图元（如 `interval`）的 `properties.projectionOptions` */
  cell?: ZodType<JsonObject>;
  /** 校验 `projectSegment` / `projectPolyline` 类图元（如 `path` / `link`）的 `properties.projectionOptions` */
  segment?: ZodType<JsonObject>;
  /** `projectCell` 参数键到伴生单元投影通道定义的映射表（自动注册并限定仅本坐标系与区间类图元可用） */
  cellChannels?: Readonly<Record<string, AnyChannelDefinition>>;
}>;

/**
 * 坐标系运行时定义（薄几何声明契约）
 * @description 仅声明位置角色策略、两段纯几何布局 `layout → createFrame` 与静态 `guides`；
 *   数据收集、比例尺推导、不可变范围重建与刻度解析统一由 `resolve/coordinate` 编排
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
  /** 该坐标系消费的规范前缀位置角色元组（`['x']`、`['x', 'y']` 或 `['x', 'y', 'z']`），用于 required-channel 与 guide-dimension 校验 */
  roles: CoordinateRoleTuple;
  /** 预建阶段各角色的初始数值范围；对某角色返回 `null` 表示延迟至 `layout` 返回该角色范围后再建尺 */
  initialRanges?: (
    operation: TCoordinateOperation,
    size: Readonly<{ width: number; height: number }>,
  ) => Readonly<Partial<Record<DimensionRole, NumericRange | null>>>;
  /** 该坐标系接受的图元 `properties.projectionOptions` 校验与伴生单元投影通道映射声明（内置与自定义共用同一契约） */
  projection?: CoordinateProjectionDefinition;
  /** 第一段纯几何布局：根据预建比例尺与逐轴刻度计算 `plotArea`、角色逻辑 `ranges` 与自定义布局状态 */
  layout: (operation: TCoordinateOperation, context: CoordinateLayoutContext) => TLayout;
  /** 第二段纯空间帧构造：基于最终不可变比例尺与 `layout` 状态构造 `CoordinateFrame` */
  createFrame: (operation: TCoordinateOperation, layout: TLayout, context: CoordinateFrameContext) => CoordinateFrame;
  /** 可选的静态空间引导几何定义；由 `resolve` 层绑定 `operation`/`frame`/`layout` 产出 `CoordinateGuideCapability` */
  guides?: CoordinateGuideDefinition<TCoordinateOperation, TLayout>;
};

/** `createCoordinateFrame` 的运行时投影与可选能力配置 */
export type CoordinateFrameOptions = Omit<CoordinateFrame, 'type' | 'roles'>;

/**
 * registry 内部使用的宽类型（同步擦除 `TOperation` 与 `TLayout` 逆变位）
 * @description registry 需要存放不同操作与布局泛型的 definition；取出后由具体 schema parse 与布局结果配对调用
 */
export type AnyCoordinateDefinition = Omit<
  CoordinateDefinition<IRPlotCoordinateOperation, CoordinateLayout>,
  'type' | 'initialRanges' | 'schema' | 'layout' | 'createFrame' | 'guides'
> & {
  /** 坐标系唯一注册键 */
  type: string;
  /** 不同 definition 的 schema 泛型不同，registry 只负责执行 parse */
  schema: ZodType;
  /** 泛型擦除后的预建初始范围声明 */
  initialRanges?: (
    operation: never,
    size: Readonly<{ width: number; height: number }>,
  ) => Readonly<Partial<Record<DimensionRole, NumericRange | null>>>;
  /** 泛型擦除后的第一段纯几何布局钩子 */
  layout: (operation: never, context: CoordinateLayoutContext) => CoordinateLayout;
  /** 泛型擦除后的第二段纯空间帧构造钩子 */
  createFrame: (operation: never, layout: never, context: CoordinateFrameContext) => CoordinateFrame;
  /** 泛型擦除后的静态引导几何定义 */
  guides?: CoordinateGuideDefinition<never, never>;
};

/** 按规范前缀 `x → y → z` 零分配返回坐标帧的有序位置角色元组 */
export const coordinateRoleNames = (roles: CoordinateRoles): CoordinateRoleTuple =>
  roles.z !== undefined ? ROLES_3D : roles.y !== undefined ? ROLES_2D : ROLES_1D;

/** 从坐标帧角色能力表提取已提供的位置比例尺映射（仅包含非 `undefined` 项） */
export const extractCoordinateRoleScales = (roles: CoordinateRoles): Partial<Record<DimensionRole, PositionScale>> => {
  const scales: Partial<Record<DimensionRole, PositionScale>> = {};
  if (roles.x.scale !== undefined) scales.x = roles.x.scale;
  if (roles.y?.scale !== undefined) scales.y = roles.y.scale;
  if (roles.z?.scale !== undefined) scales.z = roles.z.scale;
  return scales;
};

/**
 * 按规范角色名（`x` / `y` / `z`）读取已精确解析的 coordinate operation 的位置 scale 名称
 * @param definition 包含位置角色声明的坐标定义
 * @param operation 已按该定义解析的坐标操作
 * @returns 当前定义角色上的具名比例尺绑定
 */
export const readCoordinateScaleNames = (
  definition: Pick<AnyCoordinateDefinition, 'roles'>,
  operation: IRPlotCoordinateOperation,
): CoordinateScaleNames => {
  const scaleNames: Partial<Record<DimensionRole, string>> = {};

  for (const role of definition.roles) {
    const scaleName = Reflect.get(operation, role);
    if (typeof scaleName === 'string') scaleNames[role] = scaleName;
  }

  return scaleNames;
};

/**
 * 按规范角色名（`x` / `y` / `z`）把位置 scale 名称写回 coordinate operation
 * @description 消费原始 Source operation，保留其它配置并写入适用角色的比例尺名称，不重复解析
 * @param definition 包含位置角色声明的坐标定义
 * @param operation 尚未应用字段转换的 Source 坐标操作
 * @param scaleNames 待写入的位置角色与比例尺名称
 * @returns 保留其它配置并写入适用绑定的坐标操作
 */
export const bindCoordinateScaleNames = (
  definition: Pick<AnyCoordinateDefinition, 'roles'>,
  operation: IRPlotCoordinateOperation,
  scaleNames: CoordinateScaleNames,
): IRPlotCoordinateOperation => {
  const applicableScaleNames: Partial<Record<DimensionRole, string>> = {};

  for (const role of definition.roles) {
    const scaleName = scaleNames[role];
    if (scaleName !== undefined) applicableScaleNames[role] = scaleName;
  }

  return { ...operation, ...applicableScaleNames };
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
 * @description 保留注册的真实 `type`，按规范前缀 `x` / `x, y` / `x, y, z` 聚合单角色能力表，并挂载必填的 `mapRoles` / `projectPoint` 两段投影及四个统一三态几何槽位（`plotAreaGeometry`、`projectCell`、`projectSegment`、`projectPolyline`：省略启用默认兜底、传值覆写、`null` 显式禁用）
 * @param type 已注册的坐标类型名称
 * @param roles 按规范前缀聚合的位置角色能力表，键集合决定维度及 `mapRoles` / `projectPoint` 的向量槽位顺序（恒为 `x → y → z`）
 * @param options 坐标帧核心投影函数与可选三态几何槽位配置，详见 `CoordinateFrameOptions`
 * @returns 供图元、引导几何、位置调整与定位器共用的纯空间坐标帧
 */
export const createCoordinateFrame = (
  type: string,
  roles: CoordinateRoles,
  options: CoordinateFrameOptions,
): CoordinateFrame => ({
  type,
  roles,
  mapRoles: options.mapRoles,
  projectPoint: options.projectPoint,
  ...pickDefined(options, COORDINATE_FRAME_OPTION_KEYS),
});
