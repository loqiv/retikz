import type { TextBlockMeasurer } from '@retikz/core';
import type {
  AnyDataReducerDefinition,
  AnyDataRegressionDefinition,
  AnyDataSelectorDefinition,
  AnyDataTransformDefinition,
  ApplyDataTransformsOptions,
  DataTransformContext,
  FieldFormatDefinition,
  FieldOrderDefinition,
  FieldResolver,
  FieldSourcePathMap,
  ScaleDefinition,
} from '@retikz/data';
import type { BoundsInsets } from '@retikz/math';

import type {
  AnchorIdGenerator,
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  AnyPositionAdjustmentDefinition,
  LabelResolver,
  PlotThemeDefinition,
  PlotWarning,
  PlotWarningCode,
  PositionScalePolicy,
} from '../../contract';
import type { AnyMarkDefinition } from '../../providers';
import type { PlotMark } from '../../schemas';

/** Plot 运行时布局覆盖，未声明字段沿用默认布局值 */
export type PlotLayoutOverrides = {
  /**
   * 整图宽度（用户坐标单位）
   * @default 480
   */
  width?: number;
  /**
   * 整图高度（用户坐标单位）
   * @default 300
   */
  height?: number;
  /**
   * 标签字号，供测量占位与绘制共用
   * @default 11
   */
  fontSize?: number;
  /** 逐边覆盖自动测量的边距 */
  margin?: Partial<BoundsInsets>;
};

/** 纯编译阶段使用的领域扩展定义集合（零 Core 场景树 IR、不含 `markLowers`） */
export type PlotCompileDefinitions = {
  /** 当前请求注入的分类顺序定义 */
  fieldOrders?: ReadonlyArray<FieldOrderDefinition>;
  /** 运行时注入的命名 Plot 主题定义 */
  plotThemeDefinitions?: ReadonlyArray<PlotThemeDefinition>;
  /**
   * 自定义坐标系定义列表
   * @description 用于解析 `coordinate` 中的自定义 `type` 投影几何；遇到未注册类型时直接报错
   */
  coordinates?: Array<AnyCoordinateDefinition>;
  /** 自定义数据变换定义列表，与内置变换共用同一注册表 */
  dataTransforms?: Array<AnyDataTransformDefinition>;
  /** 当前运行注入的回归拟合定义列表 */
  dataRegressions?: Array<AnyDataRegressionDefinition>;
  /** 自定义统计归约器定义列表，与内置归约器共用同一注册表 */
  dataReducers?: Array<AnyDataReducerDefinition>;
  /** 自定义行选择器定义列表，与内置选择器共用同一注册表 */
  dataSelectors?: Array<AnyDataSelectorDefinition>;
  /** 自定义比例尺定义列表，位置比例尺与通道比例尺共用注册表 */
  scales?: Array<ScaleDefinition>;
  /** 自定义数学映射在位置坐标轴上的消费策略（按比例尺类型名称索引） */
  positionScalePolicies?: Readonly<Record<string, PositionScalePolicy>>;
  /** 自定义视觉通道定义列表，图元与标签视觉通道共用注册表 */
  channels?: Array<AnyChannelDefinition>;
  /** 自定义位置调整定义列表，与内置调整按 `kind` 共用注册表 */
  positionAdjustments?: ReadonlyArray<AnyPositionAdjustmentDefinition>;
  /** 自定义字段格式定义列表，提供推断类型与规范化解析器 */
  formats?: Array<FieldFormatDefinition>;
};

/** Plot 使用的本地同步数据计算实现集合 */
export type PlotImplementations = {
  /** 本地同步数据变换实现；通用 Promise 执行器经异步作者准备接入 */
  dataTransforms?: ApplyDataTransformsOptions['dataTransformImplementations'];
  /** 本地同步数据归约实现 */
  dataReducers?: ApplyDataTransformsOptions['dataReducerImplementations'];
  /** 本地同步数据选择实现 */
  dataSelectors?: ApplyDataTransformsOptions['dataSelectorImplementations'];
  /** 本地同步数据回归实现 */
  dataRegressions?: ApplyDataTransformsOptions['dataRegressionImplementations'];
};

/** 纯领域编译阶段选项（不含 `markLowers`，供 `compile` 与 `CompiledPlotPlan` 独立消费） */
export type PlotCompileOptions = {
  /** 布局尺寸、字号与边距覆盖 */
  layout?: PlotLayoutOverrides;
  /** 纯编译阶段的扩展定义（不含 `markLowers`） */
  definitions?: PlotCompileDefinitions;
  /** 本地同步数据计算实现 */
  implementations?: PlotImplementations;
  /**
   * 开启图层与系列来源追踪。有 Plot `id` 时生成带此前缀的内部标识。`datumProvenance: true` 或提供 `datumIdField` 也会开启追踪
   * @default false
   */
  provenance?: boolean;
  /**
   * 为每个数据项节点写入来源 `meta`，同时开启图层与系列追踪
   * @default false
   */
  datumProvenance?: boolean;
  /** 指定字段即开启来源追踪。有 Plot `id` 时按字段生成 `<plotId>.datum.<规范化值>`，字段缺失、跨图元重复或规范化后冲突均报错 */
  datumIdField?: string;
  /** 供 `AnchorId.generator` 引用的运行时标识生成函数表 */
  anchorIdGenerators?: Record<string, AnchorIdGenerator>;
  /** 按数据集引用名配置的逻辑字段到物理数据路径映射表；需配合 `data.model` 使用 */
  datasetFieldMaps?: Record<string, FieldSourcePathMap>;
  /**
   * 是否抽样校验绑定数据的字段缺失与类型兼容性
   * @default false
   */
  validateData?:
    | boolean
    | {
        /**
         * 启用数据校验时检查的最大样本行数
         * @default 100
         */
        sampleRows?: number;
      };
  /**
   * 非法或缺失字段值的处理策略
   * @description `'skip'` 在归一化阶段写入 `NaN` 或 `undefined` 哨兵并由下游跳过非法几何；`'error'` 在变换前对参与字段全量校验并在首个非法或缺失值处报错
   * @default 'skip'
   */
  invalid?: 'skip' | 'error';
  /** 程序化字段解析回调，按字段名覆盖类型或自定义取值；返回 `undefined` 时回退内置类型推断与转换 */
  resolveField?: FieldResolver;
  /**
   * 按图元 `id` 索引的运行时标签文本回调
   * @description 优先级高于字段绑定与固定文本内容，同时适用于附属标签与文本点图元；未命中 `id` 的图元沿用声明式配置
   */
  resolveLabel?: Record<string, LabelResolver>;
  /** 自定义命名配色方案插值器表，供比例尺按名称解析颜色插值函数 */
  colorSchemes?: Record<string, (t: number) => string>;
  /**
   * 启用的运行时数据异常告警类型白名单
   * @description 省略时默认开启 `missing-channel-value`、`invalid-channel-value` 与 `unconsumed-channel`；传 `[]` 关闭全部告警
   */
  warnings?: ReadonlyArray<PlotWarningCode>;
  /** 单次下沉完成时接收每条已启用聚合告警的回调；未提供时不向控制台输出 */
  onWarning?: (warning: PlotWarning) => void;
};

/** 纯编译阶段的布局环境选项（不写入 Plot IR、不含 `markLowers`） */
export type PlotCompileLayoutOptions = PlotCompileOptions & {
  /** 当前 Core 编译环境的文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
};

/** 同步编译与异步数据准备共用的 Plot 领域注册表集合 */
export type PreparedPlotRegistries = {
  /** 数据变换语义定义注册表 */
  dataTransforms: ReadonlyMap<string, AnyDataTransformDefinition>;
  /** 数据变换运行时上下文（含算子定义与同步实现注册表） */
  transformContext: Partial<DataTransformContext>;
  /** Plot 比例尺定义注册表 */
  scales: ReadonlyMap<string, ScaleDefinition>;
  /** 内置图元行为定义注册表 */
  marks: Readonly<Record<PlotMark, AnyMarkDefinition>>;
  /** 位置调整定义注册表 */
  positionAdjustments: ReadonlyMap<string, AnyPositionAdjustmentDefinition>;
  /** 分类字段顺序定义注册表 */
  fieldOrders: ReadonlyMap<string, FieldOrderDefinition>;
};
