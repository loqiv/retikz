import type { IRScope, TextBlockMeasurer } from '@retikz/core';
import type { DataRecord, IRDataScalarValue } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';
import type { ZodType } from 'zod';

import type { IRPlotAxisGuide, IRPlotCoordinateOperation, IRPlotMark, IRPlotScaleOperation } from '../../schemas';
import type { AnyChannelDefinition } from '../channel';
import type { CoordinateDomainPaddingCapability, PositionScale, PositionScaleContinuity, TickSet } from '../scale';
import type { CellGeometry } from './cell';
import type { CoordinateFrame, DimensionRole } from './types';

/**
 * 坐标系 definition 的解析结果
 * @description 仅包含空间求解产物：`frame` 负责图元投影与可选轴/网格下沉，`plotArea` 供布局、裁切与定位器使用
 */
export type CoordinateResolution = {
  /** mark、guide 与 locator 共用的运行时坐标帧 */
  frame: CoordinateFrame;
  /** 当前坐标系计算出的绘图区 */
  plotArea: BoundsRect;
};

/** 轴溢出收敛单轮回算结果 */
export type CoordinateAxisReserveStep = Readonly<{
  /** 本轮需累加到 `guideReserve` 的四边留白增量 */
  delta: BoundsInsets;
  /** 本轮原始四边视觉溢出量，供下一轮收敛判断使用；省略时默认等于 `delta` */
  overflow?: BoundsInsets;
}>;

/** 外层轴溢出收敛轮次传给 `CoordinateDefinition.refineAxisReserve` 的上下文 */
export type CoordinateAxisReserveContext = Readonly<{
  /** 当前轮次已解析的坐标帧 */
  frame: CoordinateFrame;
  /** 当前轮次已解析的绘图区 */
  plotArea: BoundsRect;
  /** 当前轮次参与布局的坐标轴配置列表 */
  guides: ReadonlyArray<IRPlotAxisGuide>;
  /** 当前轮次下沉得到的坐标轴图层（与 `guides` 一一对应，空轴为 `null`） */
  axisLayers: ReadonlyArray<IRScope | null>;
  /** 画布宽度 */
  width: number;
  /** 画布高度 */
  height: number;
  /** 引导标签与标题使用的基础字号 */
  fontSize: number;
  /** Core 文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /** 当前收敛轮次下标（从 `0` 开始） */
  pass: number;
  /** 上一轮计算得到的四边溢出量（第 `0` 轮为全零） */
  previousOverflow: BoundsInsets;
  /** 按角色覆盖的自定义刻度 */
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
  /** 解析轴候选刻度 */
  resolveGuideTicks: CoordinateDefinitionResolveContext['resolveGuideTicks'];
  /** 按 guide density 从候选刻度中筛出可见刻度 */
  sampleVisibleGuideTicks: CoordinateDefinitionResolveContext['sampleVisibleGuideTicks'];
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
 * @description 暴露坐标系无关的画布尺寸、数据收集、比例尺解析、引导组件下沉与来源追踪能力
 */
export type CoordinateDefinitionResolveContext = {
  /** 当前 Plot 入口作用域绑定的 Core 无槽位文本块逻辑尺寸测量器；生成嵌套 Scope 覆写字体或宽度默认时需在节点上显式同步 */
  textMeasurer: TextBlockMeasurer;
  /** 画布宽度 */
  width: number;
  /** 画布高度 */
  height: number;
  /** guide / label 使用的基础字号 */
  fontSize: number;
  /** 用户传入的边距覆盖；自定义坐标系可选择是否消费 */
  margin?: Partial<BoundsInsets>;
  /** plot layout / decoration 触发的自动预留；内置坐标系把它叠加到自动 plotArea 边距 */
  layoutReserve?: Partial<BoundsInsets>;
  /** 图例预留区域；内置坐标系据此收窄绘图区，自定义坐标系可按需决定是否消费 */
  legendReserve: Partial<BoundsInsets>;
  /** 外层轴溢出收敛累计追加的引导留白；内置坐标系将其叠加到绘图区留白中 */
  guideReserve?: Partial<BoundsInsets>;
  /** overlay scope 共享的目标 plotArea；给定时坐标系仍独立训练 scale，但使用该矩形作为 range */
  plotAreaOverride?: BoundsRect;
  /** 指定 role 的逻辑布局范围覆盖（未应用目标比例尺 `reverse`）；用于 scaffold track 与 placement 约束传递角色范围 */
  roleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>;
  /** 按定位角色收集 mark 通道原始值；includeBaseline 用于需要把 baseline 纳入连续域的值轴 */
  collectRoleValues: (role: DimensionRole, opts?: { includeBaseline?: boolean }) => Array<unknown>;
  /** 按内置坐标系语义收集定位值；会保留 interval bounds / baseline 的既有特殊域贡献 */
  collectPositionValues: (
    role: DimensionRole,
    opts?: { axis?: 'primary' | 'secondary'; includeBaseline?: boolean },
  ) => Array<unknown>;
  /** 为角色位置由区间边界推导的标记覆盖坐标轴刻度 */
  collectAxisTicks: (role: DimensionRole) => TickSet | undefined;
  /** 解析轴 / 网格候选刻度；由 resolve 层注入，provider 不直接依赖 guide resolver */
  resolveGuideTicks: (
    scale: PositionScale,
    source?: NonNullable<IRPlotAxisGuide['ticks']>,
    labelFormat?: Exclude<IRPlotAxisGuide['tickLabels'], false | undefined>,
  ) => TickSet;
  /** 按 guide density 从候选刻度中筛出可见刻度；由 resolve 层注入 */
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
  buildPositionScale: (def: IRPlotScaleOperation, values: Array<unknown>, range: NumericRange) => PositionScale;
  /** 校验 interval / area 等依赖 baseline 的 mark 是否可安全使用当前 scale 类型（type 串，含自定义） */
  assertBaselineScaleCompatible: (scaleType: string, marks: ReadonlyArray<IRPlotMark>) => void;
  /** 当前 plot 内参与初始留白估算的 axis guide（只读） */
  axisGuides: ReadonlyArray<IRPlotAxisGuide>;
  /** 已解析的外部数据行；高级坐标系可按需读取完整数据 */
  rows: Array<DataRecord>;
  /** 当前 plot 的 mark 列表；主要用于 scale 兼容性与坐标系特定校验 */
  marks: ReadonlyArray<IRPlotMark>;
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
  /** 根据当前轮次已下沉的坐标轴计算还需追加的四边留白；返回 `null` 表示已收敛 */
  refineAxisReserve?: (
    operation: TCoordinateOperation,
    context: CoordinateAxisReserveContext,
  ) => CoordinateAxisReserveStep | null;
  /** 将 coordinate operation 单遍解析为运行时 `frame` 与 `plotArea` */
  resolve: (operation: TCoordinateOperation, ctx: CoordinateDefinitionResolveContext) => CoordinateResolution;
};

/** 坐标定义参与位置比例尺名称读写时的最小结构契约 */
export type CoordinateScaleBindingDefinition = Readonly<{
  /** 坐标系支持的位置角色列表 */
  roles: ReadonlyArray<DimensionRole>;
  /** 校验坐标操作的 Zod schema */
  schema: ZodType;
  /** 可选的比例尺名称读写钩子；省略时按角色同名字段读写 */
  scaleBinding?: Readonly<{
    /** 从已解析坐标操作读取各角色的比例尺名称 */
    read: (operation: never) => CoordinateScaleNames;
    /** 将角色比例尺名称写回坐标操作 */
    bind: (source: IRPlotCoordinateOperation, scaleNames: CoordinateScaleNames) => IRPlotCoordinateOperation;
  }>;
}>;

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
 *   roles 决定 mark 必填位置通道，resolve 把 JSON operation 解析成运行时 frame 与 guide 层。内置坐标系和
 *   自定义坐标系都应通过这个对象进入 registry，避免内置白名单与扩展补丁接口分叉
 * @remarks 当前 helper 只做 `CoordinateDefinition` 类型约束并原样返回定义对象；保留稳定入口是为了与其它 registry API 对齐，并为后续运行时校验、默认值归一或泛型收敛预留 contract hook
 * @template TType 从定义的 `type` 推断的注册键，约束坐标操作的判别值
 * @template TCoordinateOperation 坐标系 schema 解析的操作类型，关联尺度绑定与坐标解析
 * @param def 坐标配置 Schema、位置角色与解析能力
 * @returns 原样返回传入的定义对象
 */
export const defineCoordinate = <
  const TType extends string,
  TCoordinateOperation extends IRPlotCoordinateOperation & { type: NoInfer<TType> },
>(
  def: CoordinateDefinition<TCoordinateOperation, TType>,
): CoordinateDefinition<TCoordinateOperation, TType> => def;

/** `createCoordinateFrame` 的可选运行时能力配置 */
export type CoordinateFrameOptions = {
  /**
   * 是否支持绘图区背景、边框和区域锚点
   * @default true
   */
  supportsPlotArea?: boolean;
  /** 当前坐标系绘图区背景与边框的 Core 节点几何描述；省略时默认绘制 `plotArea` 轴对齐矩形 */
  plotAreaGeometry?: CellGeometry;
  /**
   * 是否支持闭合或基线闭合的 `PathMark`（`closed: true`、`closure` 或 `encodings.closure.baseline`）
   * @default false
   */
  supportsClosedPath?: boolean;
  /**
   * 当 `PathMark` 未显式指定 `closed` 时是否默认闭合首尾
   * @default false
   */
  defaultPathClosed?: boolean;
  /**
   * 是否支持沿屏幕坐标轴单调的 `monotoneX` / `monotoneY` 曲线插值；为 `false` 时回落为 `linear`
   * @default true
   */
  supportsAxisMonotoneCurve?: boolean;
  /** 是否支持正交单元投影；显式设为 `false` 时关闭二维默认多点采样兜底 */
  supportsCellProjection?: boolean;
  /** 各角色位置比例尺，供引导组件与区间图元构造使用；省略表示该坐标系不绘制坐标轴 */
  roleScales?: Partial<Record<DimensionRole, PositionScale>>;
  /** 映射后角色递增的屏幕切向；提供时必须同时提供两段投影 */
  tangentAt?: CoordinateFrame['tangentAt'];
  /** 正交单元到 Core 节点几何的闭式或自定义投影覆写；省略时对二维 `projectMappedRoles` 坐标帧启用默认多点采样兜底 */
  projectCell?: CoordinateFrame['projectCell'];
  /** 映射后的角色端点沿坐标几何连接 */
  projectSegment?: CoordinateFrame['projectSegment'];
  /** 沿坐标几何投影有序映射角色顶点序列，支持闭合回连与坐标系专属投影覆盖 */
  projectPolyline?: CoordinateFrame['projectPolyline'];
  /** 原始角色值经位置比例尺映射；支持角色空间位置调整与默认单元采样时须与 `projectMappedRoles` 一同提供 */
  mapRoles?: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  /** 已映射角色值投影到屏幕；支持角色空间位置调整与默认单元采样时须与 `mapRoles` 一同提供 */
  projectMappedRoles?: (values: ReadonlyArray<number>) => Position | null;
  /** 角色空间位置调整边界约束所需的坐标边界度量 */
  placementBoundary?: NonNullable<CoordinateFrame['placementBoundary']>;
  /** 在已有坐标帧上直接下沉坐标轴图层的可选能力；须按 `guides` 原顺序返回等长数组，空轴保留 `null` 槽位；省略时由 `pipeline/guide` 回退通用曲轴 */
  lowerAxis?: CoordinateFrame['lowerAxis'];
  /** 在已有坐标帧上直接下沉网格图层的可选能力；省略时若作者显式开启并派发到当前帧的 `guide.grid` 将报错 */
  lowerGrid?: CoordinateFrame['lowerGrid'];
};

/**
 * 创建通用坐标帧
 * @description 把 definition 注册 type、roles 与 projectRoles 包成 CoordinateFrame。`type` 会保留调用方注册的真实判别值，
 *   不会压成 `custom`；point/path/region 等按 `projectRoles` 投影，当 `roles.length === 2` 时 `project` 自动委托给 `projectRoles([x, y])`，否则固定返回 `null`。第四参 options 逐项声明额外能力：
 *   roleScales 允许 guide / interval 构造读取 scale，mapRoles / projectMappedRoles 开启两段 position projection 与二维默认单元采样兜底，
 *   placementBoundary 开启 role-space containment，tangentAt 提供局部切向，projectSegment / projectPolyline 提供坐标路径与折线投影，
 *   supportsClosedPath / defaultPathClosed / supportsAxisMonotoneCurve 声明路径闭合与曲线能力，projectCell 提供闭式或自定义单元投影覆写，
 *   supportsCellProjection 可显式关闭默认单元采样兜底，plotAreaGeometry 覆盖非矩形绘图区背景与边框，lowerAxis / lowerGrid 提供帧级引导下沉能力。
 *   supportsPlotArea 默认开启，可显式设为 false；其它未声明的能力保持不可用并由消费方 fail-loud
 * @param type 已注册的坐标类型名称
 * @param roles 投影函数接收的位置角色顺序
 * @param projectRoles 原始角色值到屏幕位置的投影函数
 * @param options 按需声明比例尺、分段投影、路径闭合、单元投影与网格下沉等能力
 * @returns 供图元、坐标轴与定位器共用的坐标帧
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
  ...(options?.supportsPlotArea !== undefined ? { supportsPlotArea: options.supportsPlotArea } : {}),
  ...(options?.plotAreaGeometry !== undefined ? { plotAreaGeometry: options.plotAreaGeometry } : {}),
  ...(options?.supportsClosedPath !== undefined ? { supportsClosedPath: options.supportsClosedPath } : {}),
  ...(options?.defaultPathClosed !== undefined ? { defaultPathClosed: options.defaultPathClosed } : {}),
  ...(options?.supportsAxisMonotoneCurve !== undefined
    ? { supportsAxisMonotoneCurve: options.supportsAxisMonotoneCurve }
    : {}),
  ...(options?.supportsCellProjection !== undefined ? { supportsCellProjection: options.supportsCellProjection } : {}),
  ...(options?.roleScales !== undefined ? { roleScales: options.roleScales } : {}),
  ...(options?.mapRoles !== undefined ? { mapRoles: options.mapRoles } : {}),
  ...(options?.projectMappedRoles !== undefined ? { projectMappedRoles: options.projectMappedRoles } : {}),
  ...(options?.placementBoundary !== undefined ? { placementBoundary: options.placementBoundary } : {}),
  ...(options?.tangentAt !== undefined ? { tangentAt: options.tangentAt } : {}),
  ...(options?.projectSegment !== undefined ? { projectSegment: options.projectSegment } : {}),
  ...(options?.projectPolyline !== undefined ? { projectPolyline: options.projectPolyline } : {}),
  ...(options?.projectCell !== undefined ? { projectCell: options.projectCell } : {}),
  ...(options?.lowerAxis !== undefined ? { lowerAxis: options.lowerAxis } : {}),
  ...(options?.lowerGrid !== undefined ? { lowerGrid: options.lowerGrid } : {}),
});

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
  scaleBinding?: Readonly<{
    /** 读取坐标操作当前声明的位置尺度名称 */
    read: (operation: never) => CoordinateScaleNames;
    /** 把选中的位置尺度名称写入坐标操作并返回新描述 */
    bind: (source: IRPlotCoordinateOperation, scaleNames: CoordinateScaleNames) => IRPlotCoordinateOperation;
  }>;
  /** 泛型擦除后的可选轴溢出收敛回算钩子；调用前必须先用 `schema` 收窄 `operation` */
  refineAxisReserve?: (operation: never, context: CoordinateAxisReserveContext) => CoordinateAxisReserveStep | null;
  /** 内部宽类型占位；真正调用前必须用该 definition.schema 解析 operation */
  resolve: (operation: never, ctx: CoordinateDefinitionResolveContext) => CoordinateResolution;
};
