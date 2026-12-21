import type { Awaitable } from '@retikz/foundation';

import type { DataRecord } from '../_shared';
import type { FieldModel } from '../model';
import type { AnyDataReducerImplementation } from '../operators/reducer';
import type { AnyDataRegressionImplementation } from '../operators/regression';
import type { AnyDataSelectorImplementation } from '../operators/selector';
import type { DataLineageOptions, DataLineageRun } from '../provenance';
import type {
  AnyDataTransformDefinition,
  AnyDataTransformImplementation,
  DataTransformResolution,
  DataTransformStage,
  IRDataExecution,
} from '../transform';

/** 一次数据变换执行的输出结果 */
export type DataTransformResult = Readonly<{
  /** 规范化后的数据行，可携带运行时来源标记 */
  rows: Array<DataRecord>;
  /** 输出数据对应的字段模型与类型信息 */
  model: FieldModel;
  /** 输入保留的历史事件及本次执行保留的新增事件 */
  lineage?: DataLineageRun;
}>;

/** 能力预检失败时的结构化诊断条目 */
export type DataTransformDiagnostic = Readonly<{
  /** 出错变换阶段在声明数组中的零基下标；源级失败时省略 */
  operationIndex?: number;
  /** 可定位的参数或算子路径 */
  path?: string;
  /** 诊断分类码 */
  code: string;
  /** 失败原因说明 */
  message: string;
}>;

/**
 * 变换阶段接收的实际数据输入；原生数据源句柄仅用于首阶段
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type InputDataTransformStage<TSource> =
  | Readonly<{
      /** 首阶段原生数据源输入判别值 */
      kind: 'source';
      /** 仅在首阶段消费的原生数据源句柄 */
      source: TSource;
      /** 输入源已确定的字段模型 */
      model: FieldModel;
    }>
  | Readonly<{
      /** 上游阶段计算结果输入判别值 */
      kind: 'result';
      /** 上一阶段产出的数据行、字段模型及血缘记录 */
      result: DataTransformResult;
    }>;

/**
 * 能力预检阶段使用的输入描述（仅携带源句柄或字段模型，不含实际行数据）
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformInputDescriptor<TSource> =
  | Readonly<{
      /** 原生数据源预检判别值 */
      kind: 'source';
      /** 用于查询外部执行能力的原生源句柄 */
      source: TSource;
      /** 当前阶段可见的字段模型 */
      model: FieldModel;
    }>
  | Readonly<{
      /** 下游结果模型预检判别值 */
      kind: 'result';
      /** 当前阶段预期可见的字段模型 */
      model: FieldModel;
    }>;

/** 整次执行请求固定的溯源与血缘记录要求 */
export type DataTransformExecutionRequirements = Readonly<{
  /** 各阶段是否须保留输入行已有的来源标记 */
  preserveProvenance: boolean;
  /** 可选血缘记录开关、采样预算与事件接收器 */
  lineage?: DataLineageOptions;
}>;

/** 单次变换执行请求的覆盖选项 */
export type DataTransformRequestOptions = Readonly<{
  /** 本次请求的根执行策略覆写 */
  dataExecution?: IRDataExecution;
  /** 要求保留已有行来源，不会给未标记的行编号。`executeDataTransforms` 自动识别输入结果的已有标记 */
  provenance?: boolean;
  /**
   * 传 `true` 使用默认配置，传对象自定义记录。省略或传 `false` 时不主动记录新事件，已有历史仍可随结果返回
   * @default false
   */
  lineage?: boolean | DataLineageOptions;
  /** 用于中止本次预检与计算的取消信号 */
  signal?: AbortSignal;
}>;

/**
 * 通过预检并绑定至特定语义定义的单阶段计算入口
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformStageImplementation<TSource> = Readonly<{
  /** 该实现所对应的变换语义定义身份 */
  definition: AnyDataTransformDefinition;
  /** 执行本阶段变换并返回带有完整字段模型的结果 */
  execute: (input: InputDataTransformStage<TSource>) => Awaitable<DataTransformResult>;
}>;

/**
 * 单个变换阶段的能力支持判定结果
 * @description 明确区分“支持/不支持”与能力查询过程中的运行时异常
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformStageSupport<TSource> =
  | Readonly<{
      /** 表示该阶段可由对应实现承接 */
      kind: 'supported';
      /** 通过预检的阶段计算入口 */
      implementation: DataTransformStageImplementation<TSource>;
    }>
  | Readonly<{
      /** 表示该阶段无法由当前入口承接 */
      kind: 'unsupported';
      /** 不支持的原因，必须提供至少一条可定位的诊断 */
      diagnostics: Array<DataTransformDiagnostic>;
    }>;

/**
 * 外部计算引擎的能力匹配提供者
 * @description 预检不读取行数据。支持时实现必须引用 `stage.definition` 本身。仅带非空诊断的 `unsupported` 允许混合模式尝试本地实现。未注册、查询异常、空诊断或定义引用不符会使预检拒绝
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformImplementationProvider<TSource> = Readonly<{
  /** 根据阶段参数、子算子、输入形态与来源要求返回支持判定结果 */
  resolve: (
    stage: DataTransformStage,
    context: Readonly<{
      operationIndex: number;
      input: DataTransformInputDescriptor<TSource>;
      requirements: DataTransformExecutionRequirements;
      signal?: AbortSignal;
    }>,
  ) => Awaitable<DataTransformStageSupport<TSource>>;
}>;

/**
 * 具名外部执行提供者注册项
 * @description 仅完成注册映射，不会自动启用外部执行模式；需配合 `IRDataExecution` 使用
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformProviderRegistration<TSource> = Readonly<{
  /** 执行配置 `dataExecution.external` 中引用的唯一名称 */
  name: string;
  /** 负责能力预检与阶段计算的外部提供者 */
  provider: DataTransformImplementationProvider<TSource>;
}>;

/**
 * 创建数据变换执行器时的默认策略与本地/外部实现配置
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformExecutionOptions<TSource> = Readonly<{
  /** 最低优先级的默认执行策略 */
  dataExecution?: IRDataExecution;
  /** 按唯一名称引用的外部执行提供者列表 */
  externalProviders?: ReadonlyArray<DataTransformProviderRegistration<TSource>>;
  /** 额外注册的本地变换计算实现 */
  dataTransformImplementations?: ReadonlyArray<AnyDataTransformImplementation>;
  /** 额外注册的本地统计归约实现 */
  dataReducerImplementations?: ReadonlyArray<AnyDataReducerImplementation>;
  /** 额外注册的本地行选择实现 */
  dataSelectorImplementations?: ReadonlyArray<AnyDataSelectorImplementation>;
  /** 额外注册的本地回归拟合实现 */
  dataRegressionImplementations?: ReadonlyArray<AnyDataRegressionImplementation>;
  /** 原生源由首个本地阶段直接读取或变换链为空时，必须提供此回调。缺少时预检返回 `NO_MATERIALIZER`，通过后仅在执行时物化 */
  materializeSource?: (
    source: TSource,
    model: FieldModel,
    context: Readonly<{
      requirements: DataTransformExecutionRequirements;
      signal?: AbortSignal;
    }>,
  ) => Awaitable<DataTransformResult>;
}>;

/** 绑定到具体输入的单次执行句柄 */
export type DataTransformExecution = Readonly<{
  /** 首次调用即消耗执行权。若此时已取消，或重复调用，同步抛错。启动后的计算失败通过 Promise 拒绝报告 */
  execute: () => Promise<DataTransformResult>;
}>;

/**
 * 预检完成后可重复绑定的阶段计划。每次绑定都要满足输入种类、源句柄、模型和来源要求
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformPreparation<TSource> =
  | Readonly<{
      /** 表示全部阶段预检通过、可绑定执行 */
      kind: 'ready';
      /** 绑定成功后返回单次执行句柄。取消、输入种类或原生源句柄不符、模型或来源不匹配、结果行值非法时同步抛错 */
      bind: (input: InputDataTransformStage<TSource>) => DataTransformExecution;
    }>
  | Readonly<{
      /** 表示存在无法承接的阶段 */
      kind: 'unsupported';
      /** 预检失败的可定位诊断列表 */
      diagnostics: Array<DataTransformDiagnostic>;
    }>;

/**
 * 将能力预检与实际计算分离的数据变换执行器
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataTransformExecutor<TSource> = Readonly<{
  /** 完成各阶段能力预检并固定实现路由；后续 `bind` 与 `execute` 严格按该计划运行 */
  prepare: (
    input: DataTransformInputDescriptor<TSource>,
    resolution: DataTransformResolution,
    options?: DataTransformRequestOptions,
  ) => Promise<DataTransformPreparation<TSource>>;
}>;

/**
 * 宿主向运行时注入的单个命名数据集输入
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataInputBinding<TSource> =
  | Readonly<{
      /** 直接行数据输入判别值 */
      kind: 'rows';
      /** 规范数据行数组 */
      rows: Array<DataRecord>;
    }>
  | Readonly<{
      /** 上游计算结果输入判别值 */
      kind: 'result';
      /** 已完成的数据变换结果及字段模型 */
      result: DataTransformResult;
    }>
  | Readonly<{
      /** 原生数据源句柄输入判别值 */
      kind: 'source';
      /** 交由对应执行器解析的原生数据源句柄 */
      source: TSource;
    }>;

/**
 * 数据集名称到运行时数据输入的映射表
 * @description 仅在运行时向宿主注入行数据、已完成结果或原生源句柄，不进入 JSON IR
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源
 */
export type DataInputBindings<TSource> = Readonly<Record<string, DataInputBinding<TSource>>>;
