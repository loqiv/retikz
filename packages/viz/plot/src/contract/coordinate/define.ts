import type { TextBlockMeasurer } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { pickDefined } from '@retikz/foundation';
import type { BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';
import type { ZodType } from 'zod';

import type { IRPlotAxisGuide, IRPlotCoordinateOperation, IRPlotScaleOperation } from '../../schemas';
import type { AnyChannelDefinition } from '../channel';
import type { CoordinateAxisLayout, CoordinateGuideCapability } from '../guide';
import type { CoordinateDomainPaddingCapability, PositionScale, PositionScaleContinuity, TickSet } from '../scale';
import type { CoordinateFrame, DimensionRole } from './types';

/**
 * 坐标系 definition 的解析结果
 * @description `frame` 提供纯空间投影能力，`plotArea` 供布局、裁切与定位器使用，可选 `guides` 提供坐标轴布局与网格曲线投影能力
 */
export type CoordinateResolution = {
  /** mark、位置调整与定位器共用的纯空间坐标帧 */
  frame: CoordinateFrame;
  /** 当前坐标系计算出的绘图区 */
  plotArea: BoundsRect;
  /** 可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，二维满足 `canProjectSegment` 的坐标系自动启用默认正交网格投影，其余维度在作者显式启用网格时报错 */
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

/**
 * 坐标系定义解析回调 `resolve` 接收的共享上下文
 * @description 暴露坐标系无关的画布尺寸、预留边距、数据收集、比例尺解析与刻度求解能力
 */
export type CoordinateDefinitionResolveContext = {
  /** 当前 Plot 入口作用域绑定的 Core 无槽位文本块逻辑尺寸测量器；传入字体与排版字段须与布局产出的 `AxisTextLayout` 保持一致 */
  textMeasurer: TextBlockMeasurer;
  /** 画布宽度 */
  width: number;
  /** 画布高度 */
  height: number;
  /** guide / label 使用的基础字号 */
  fontSize: number;
  /** 用户传入的边距覆盖；自定义坐标系可选择是否消费 */
  margin?: Partial<BoundsInsets>;
  /** 合并图例、布局装饰与外层轴溢出收敛后的四边预留；内置坐标系将其叠加到绘图区留白，自定义坐标系可按需消费 */
  reserve: BoundsInsets;
  /** overlay scope 共享的目标 plotArea；给定时坐标系仍独立训练 scale，但使用该矩形作为 range */
  plotAreaOverride?: BoundsRect;
  /** 指定 role 的逻辑布局范围覆盖（未应用目标比例尺 `reverse`）；用于 scaffold track 与 placement 约束传递角色范围 */
  roleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>;
  /** 按定位角色收集 mark 通道原始值；`includeBaseline` 用于需要把 baseline 纳入连续域的值轴 */
  collectRoleValues: (role: DimensionRole, options?: { includeBaseline?: boolean }) => Array<unknown>;
  /** 按角色覆盖的自定义刻度（如区间边界推导出的刻度） */
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
  /** 解析轴 / 网格候选刻度 */
  resolveGuideTicks: (
    scale: PositionScale,
    source?: NonNullable<IRPlotAxisGuide['ticks']>,
    labelFormat?: Exclude<IRPlotAxisGuide['tickLabels'], false | undefined>,
  ) => TickSet;
  /** 按 guide density 从候选刻度中筛出可见刻度 */
  sampleVisibleGuideTicks: (
    ticks: TickSet,
    source: NonNullable<IRPlotAxisGuide['ticks']> | undefined,
    coordinate: (value: IRDataScalarValue) => number,
  ) => TickSet;
  /** 解析某个定位角色的 scale operation；未指定 scaleName 时按数据推导默认 scale（含自定义 type） */
  resolveScaleForRole: (
    role: DimensionRole,
    scaleName: string | undefined,
    values: Array<unknown>,
  ) => IRPlotScaleOperation;
  /** 读取已注册 position scale definition 的拓扑连续性；channel scale 与未注册 type 会 fail-loud */
  resolvePositionScaleContinuity: (operation: IRPlotScaleOperation) => PositionScaleContinuity;
  /** 把 scale operation 与数据域、屏幕 range 组合成可投影的位置 scale */
  buildPositionScale: (operation: IRPlotScaleOperation, values: Array<unknown>, range: NumericRange) => PositionScale;
  /** 校验当前作用域内依赖 baseline 的图元（如 interval / area）是否可安全使用指定 scale 类型 */
  assertBaselineScaleCompatible: (scaleType: string) => void;
  /** 当前 plot 内参与初始留白估算的 axis guide（只读） */
  axisGuides: ReadonlyArray<IRPlotAxisGuide>;
};

/** 坐标系对图元 `properties.projection` 声明的投影覆盖 Schema 契约 */
export type CoordinateProjectionSchemas = Readonly<{
  /** 校验 `projectCell` 类图元（如 `interval`）的 `properties.projection` */
  cell?: ZodType<JsonObject>;
  /** 校验 `projectSegment` / `projectPolyline` 类图元（如 `path` / `link`）的 `properties.projection` */
  segment?: ZodType<JsonObject>;
}>;

/**
 * 坐标系运行时定义
 * @description definition 是含函数的运行时对象，不进入 JSON IR；IR 只保存 `{ type, ...config }` 形态的 coordinate operation
 * @template TCoordinateOperation 坐标系 schema 解析的操作类型，关联尺度绑定与坐标解析
 * @template TType 坐标系注册键，默认取操作的 `type`
 */
export type CoordinateDefinition<
  TCoordinateOperation extends IRPlotCoordinateOperation = IRPlotCoordinateOperation,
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
  /** operation 字段与统一位置 role 之间的可选 scale binding；默认使用 role 同名字段 */
  scaleBinding?: CoordinateScaleBinding<TCoordinateOperation>;
  /** 该坐标系接受的图元 `properties.projection` 校验 Schema（内置与自定义共用同一契约） */
  projectionSchemas?: CoordinateProjectionSchemas;
  /** 该坐标系伴生注册的扩展通道（经 `encodings.channels` 或 `label.channels` 绑定，仅在本坐标系下允许使用） */
  channels?: ReadonlyArray<AnyChannelDefinition>;
  /** 伴生单元投影通道名到 `projectCell` 投影参数键的映射表 */
  cellProjectionChannels?: Readonly<Record<string, string>>;
  /** 外层轴溢出收敛的最大轮数（须为有限正整数）；仅提供 `refineAxisReserve` 时生效，省略时默认 `3` */
  maxAxisReservePasses?: number;
  /** 根据当前轮次已布局的坐标轴计算还需追加的四边留白；返回 `null` 表示已收敛 */
  refineAxisReserve?: (operation: TCoordinateOperation, context: CoordinateAxisReserveContext) => BoundsInsets | null;
  /** 将 coordinate operation 单遍解析为运行时 `frame`、`plotArea` 与可选 `guides` 几何能力 */
  resolve: (operation: TCoordinateOperation, context: CoordinateDefinitionResolveContext) => CoordinateResolution;
};

/** 坐标定义参与位置比例尺名称读写时的最小结构契约 */
export type CoordinateScaleBindingDefinition = Pick<AnyCoordinateDefinition, 'roles' | 'scaleBinding'>;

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

/** `createCoordinateFrame` 的可选运行时能力配置 */
export type CoordinateFrameOptions = Pick<CoordinateFrame, (typeof COORDINATE_FRAME_OPTION_KEYS)[number]>;

/**
 * registry 内部使用的宽类型
 * @description registry 需要存放不同 operation 泛型的 definition；取出后由具体 schema parse 收窄，因此 resolve 入参在表内用 never 防止误调
 */
export type AnyCoordinateDefinition = Omit<
  CoordinateDefinition<IRPlotCoordinateOperation>,
  'type' | 'scaleBinding' | 'schema' | 'refineAxisReserve' | 'resolve'
> & {
  /** 坐标系唯一注册键 */
  type: string;
  /** 不同 definition 的 schema 泛型不同，registry 只负责执行 parse */
  schema: ZodType;
  /** 泛型擦除后的可选 scale binding；调用前必须先由 schema 收窄 operation */
  scaleBinding?: CoordinateScaleBinding<never>;
  /** 泛型擦除后的可选轴溢出收敛回算钩子；调用前必须先用 `schema` 收窄 `operation` */
  refineAxisReserve?: (operation: never, context: CoordinateAxisReserveContext) => BoundsInsets | null;
  /** 内部宽类型占位；真正调用前必须用该 definition.schema 解析 operation */
  resolve: (operation: never, context: CoordinateDefinitionResolveContext) => CoordinateResolution;
};

/**
 * 按 Definition 契约读取已精确解析的 coordinate operation 的位置 scale 名称
 * @template TCoordinateOperation 坐标系 schema 解析的操作类型，关联尺度绑定与坐标解析
 * @param definition 坐标定义及其位置角色和可选绑定钩子
 * @param operation 已按该定义解析的坐标操作
 * @returns 当前定义角色上的具名比例尺绑定
 */
export const readCoordinateScaleNames = <TCoordinateOperation extends IRPlotCoordinateOperation>(
  definition: CoordinateScaleBindingDefinition,
  operation: TCoordinateOperation,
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
  const applicableScaleNames: Record<string, string> = {};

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
 * 定义一个坐标系 definition
 * @description 这是坐标系扩展的唯一注册单元：schema 决定 IR 中允许的 coordinate operation，
 *   roles 决定 mark 必填位置通道，resolve 把 JSON operation 解析成运行时 frame 与 plotArea。内置坐标系和
 *   自定义坐标系都应通过这个对象进入 registry，避免内置白名单与扩展补丁接口分叉
 * @remarks 当前 helper 只做 `CoordinateDefinition` 类型约束并原样返回定义对象；保留稳定入口是为了与其它 registry API 对齐，并为后续运行时校验、默认值归一或泛型收敛预留 contract hook
 * @template TType 从定义的 `type` 推断的注册键，约束坐标操作的判别值
 * @template TCoordinateOperation 坐标系 schema 解析的操作类型，关联尺度绑定与坐标解析
 * @param definition 坐标配置 Schema、位置角色与解析能力
 * @returns 原样返回传入的定义对象
 */
export const defineCoordinate = <
  const TType extends string,
  TCoordinateOperation extends IRPlotCoordinateOperation & { type: NoInfer<TType> },
>(
  definition: CoordinateDefinition<TCoordinateOperation, TType>,
): CoordinateDefinition<TCoordinateOperation, TType> => definition;

/**
 * 创建运行时坐标帧
 * @description 保留注册的真实 `type`，当 `roles.length === 2` 时自动将 `project` 委托给 `projectRoles([x, y])`（否则返回 `null`），并按 `options` 挂载可选空间投影能力；提供 `projectMappedRoles` 时自动获得任意维度默认曲线与二维默认单元采样兜底（可显式设为 `false` 关闭），其余未声明能力保持不可用并由消费方显式报错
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
  project: roles.length === 2 ? (x, y) => projectRoles([x, y]) : () => null,
  projectRoles,
  ...(options === undefined ? {} : pickDefined(options, COORDINATE_FRAME_OPTION_KEYS)),
});
