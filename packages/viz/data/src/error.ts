import type { JsonValue, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** 错误详情中附带的回归方法可序列化快照，避免基础错误层反向依赖回归算子子域 */
type DataRegressionMethodDetail = Readonly<Record<string, JsonValue>> & Readonly<{ kind: string }>;

/** `@retikz/data` 对外抛出的稳定错误码 */
export const RetikzDataErrorCode = {
  /** 通用数据层错误，未被更细分类目覆盖 */
  Default: 'DATA_ERROR',
  /** 当前回归方法不适用于给定的观测值或预测区间 */
  RegressionNotApplicable: 'DATA_REGRESSION_NOT_APPLICABLE',
  /** 引用了未注册的变换、比例尺、算子、格式或排序定义 */
  ProviderUnknown: 'DATA_PROVIDER_UNKNOWN',
  /** 注册了重复或冲突的语义定义或执行实现 */
  ProviderDuplicate: 'DATA_PROVIDER_DUPLICATE',
  /** 数据变换或算子参数未能通过 Schema 解析 */
  TransformParseFailed: 'DATA_TRANSFORM_PARSE_FAILED',
  /** 数据变换语义规划、输出模型或执行解析失败 */
  TransformResolveFailed: 'DATA_TRANSFORM_RESOLVE_FAILED',
  /** 变换或输出模型引用了缺失的数据字段 */
  FieldMissing: 'DATA_FIELD_MISSING',
  /** 字段测量类型与格式或运算约束不兼容 */
  FieldIncompatible: 'DATA_FIELD_INCOMPATIBLE',
  /** 比例尺声明、定义域、值域或求值不合法 */
  ScaleInvalid: 'DATA_SCALE_INVALID',
} as const;

/** `@retikz/data` 稳定错误码取值 */
export type RetikzDataErrorCode = ValueOf<typeof RetikzDataErrorCode>;

/** 数据层校验失败中的单条结构化问题 */
export type RetikzDataErrorIssue = Readonly<{
  /** 出错参数在声明中的相对点分路径 */
  path: string;
  /** 单条校验失败说明 */
  message: string;
}>;

/** `RetikzDataError` 的结构化错误详情 */
export type RetikzDataErrorDetails = Readonly<{
  /** 导致回归拟合失败的方法配置，便于宿主补充定位信息 */
  regressionMethod?: DataRegressionMethodDetail;
  /** 失败变换阶段在声明数组中的零基下标 */
  operationIndex?: number;
  /** 出错的参数路径或字段名 */
  path?: string;
  /** 相关 provider / 变换 / 比例尺 / 格式 / 排序名称 */
  providerKey?: string;
  /** 当前可用的合法注册名列表 */
  available?: ReadonlyArray<string>;
  /** 期望的约束、契约或输入类型说明 */
  expected?: string;
  /** 实际接收到的非法值 */
  received?: unknown;
  /** 二阶段 Schema 校验失败时的细粒度问题列表 */
  issues?: ReadonlyArray<RetikzDataErrorIssue>;
}>;

/** `RetikzDataError` 构造参数 */
export type RetikzDataErrorOptions = Readonly<{
  /**
   * 细分错误码
   * @default RetikzDataErrorCode.Default
   */
  code?: RetikzDataErrorCode;
  /** 触发当前错误的底层异常或原始原因 */
  cause?: unknown;
  /** 导致回归拟合失败的方法配置，便于宿主补充定位信息 */
  regressionMethod?: DataRegressionMethodDetail;
  /** 失败变换阶段在声明数组中的零基下标 */
  operationIndex?: number;
  /** 出错的参数路径或字段名 */
  path?: string;
  /** 相关 provider / 变换 / 比例尺 / 格式 / 排序名称 */
  providerKey?: string;
  /** 当前可用的合法注册名列表 */
  available?: ReadonlyArray<string>;
  /** 期望的约束、契约或输入类型说明 */
  expected?: string;
  /** 实际接收到的非法值 */
  received?: unknown;
  /** 二阶段 Schema 校验失败时的细粒度问题列表 */
  issues?: ReadonlyArray<RetikzDataErrorIssue>;
}>;

/** 空错误详情单例，无附加定位字段时复用以避免重复分配 */
const EMPTY_DETAILS: RetikzDataErrorDetails = Object.freeze({});

/**
 * `@retikz/data` 统一抛出的结构化错误
 * @description 通过 `code`、`details` 与 `cause` 携带失败原因和定位信息，供调用方按错误码分支处理
 */
export class RetikzDataError extends RetikzError<RetikzDataErrorCode, RetikzDataErrorDetails> {
  /**
   * 创建数据层错误实例
   * @param message 面向调用者的错误描述
   * @param options 可选错误码、原始异常与定位字段
   */
  constructor(message: string, options?: RetikzDataErrorOptions) {
    const hasDetails =
      options !== undefined &&
      (options.regressionMethod !== undefined ||
        options.operationIndex !== undefined ||
        options.path !== undefined ||
        options.providerKey !== undefined ||
        options.available !== undefined ||
        options.expected !== undefined ||
        options.received !== undefined ||
        options.issues !== undefined);
    const details: RetikzDataErrorDetails = hasDetails
      ? {
          ...(options.regressionMethod === undefined ? {} : { regressionMethod: options.regressionMethod }),
          ...(options.operationIndex === undefined ? {} : { operationIndex: options.operationIndex }),
          ...(options.path === undefined ? {} : { path: options.path }),
          ...(options.providerKey === undefined ? {} : { providerKey: options.providerKey }),
          ...(options.available === undefined ? {} : { available: options.available }),
          ...(options.expected === undefined ? {} : { expected: options.expected }),
          ...(options.received === undefined ? {} : { received: options.received }),
          ...(options.issues === undefined ? {} : { issues: options.issues }),
        }
      : EMPTY_DETAILS;
    super({
      code: options?.code ?? RetikzDataErrorCode.Default,
      message,
      details,
      cause: options?.cause,
    });
  }
}
