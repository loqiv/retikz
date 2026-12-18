import type {
  FieldFormatDefinition,
  FieldOrderDefinition,
  AnyDataTransformDefinition,
  AnyDataReducerDefinition,
  AnyDataSelectorDefinition,
  AnyDataRegressionDefinition,
  AnyDataTransformImplementation,
  AnyDataReducerImplementation,
  AnyDataSelectorImplementation,
  AnyDataRegressionImplementation,
  DataInputBindings,
  DataRecord,
  DataRegressionModel,
  DataTransformExecutor,
  DataTransformResult,
  DataLineageOptions,
  RowSelection,
} from '@retikz/data';

/** 表格编译复用的数据语义定义与同步计算实现选项 */
export type TableDataOptions = Readonly<{
  /** 当前编译注入的分类字段顺序定义 */
  fieldOrderDefinitions?: ReadonlyArray<FieldOrderDefinition>;
  /** 源数据格式定义 */
  formatDefinitions?: ReadonlyArray<FieldFormatDefinition>;
  /** 数据变换语义定义 */
  dataTransformDefinitions?: ReadonlyArray<AnyDataTransformDefinition>;
  /** 统计归约语义定义 */
  dataReducerDefinitions?: ReadonlyArray<AnyDataReducerDefinition>;
  /** 选行语义定义 */
  dataSelectorDefinitions?: ReadonlyArray<AnyDataSelectorDefinition>;
  /** 回归拟合语义定义 */
  dataRegressionDefinitions?: ReadonlyArray<AnyDataRegressionDefinition>;
  /** 同步数据变换计算实现 */
  dataTransformImplementations?: ReadonlyArray<AnyDataTransformImplementation<Array<DataRecord>>>;
  /** 同步统计归约计算实现 */
  dataReducerImplementations?: ReadonlyArray<AnyDataReducerImplementation<DataRecord>>;
  /** 同步选行计算实现 */
  dataSelectorImplementations?: ReadonlyArray<AnyDataSelectorImplementation<Array<RowSelection>>>;
  /** 同步回归拟合计算实现 */
  dataRegressionImplementations?: ReadonlyArray<AnyDataRegressionImplementation<DataRegressionModel>>;
}>;

/**
 * 表格异步数据准备选项
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源；默认 `never` 表示仅接受规范结果或原始行
 */
export type TableDataPreparationOptions<TSource = never> = Readonly<{
  /** 按数据集引用名映射的规范结果、原生数据源或原始行绑定 */
  dataBindings: DataInputBindings<TSource>;
  /** 可选数据变换执行器配置与外部执行入口 */
  dataTransformExecutor?: DataTransformExecutor<TSource>;
  /** 请求取消信号 */
  signal?: AbortSignal;
  /** 数据执行事件与血缘记录选项 */
  lineage?: DataLineageOptions;
}>;

/** 已准备完成的表格数据结果；当输入为无模型且未变换的原始行时附带按需字段推断标记 */
export type PreparedTableData = DataTransformResult & { readonly sourceFieldLookup?: 'infer' };

/** 数据预检完成后生成的单次表格数据准备句柄 */
export type TableDataPreparation = Readonly<{
  /**
   * 执行数据准备并返回可供表格编译消费的结果
   * @returns 准备完成的数据结果；手工表格或未绑定数据的自定义结构表格返回 `undefined`
   */
  execute: () => Promise<PreparedTableData | undefined>;
}>;
