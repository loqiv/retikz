import type { PropertyPath, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** Table 稳定错误码枚举 */
export const RetikzTableErrorCode = {
  /** 未归入细分错误码的通用 Table 错误 */
  Default: 'TABLE_ERROR',
  /** Table 布局事务阶段执行失败 */
  TransactionStageFailed: 'TABLE_TRANSACTION_STAGE_FAILED',
  /** 引用了未注册的单元格比例尺、格式化器、呈现器、表格结构或主题 */
  ProviderUnknown: 'TABLE_PROVIDER_UNKNOWN',
  /** 注册了重复或与内置项冲突的扩展定义 */
  ProviderDuplicate: 'TABLE_PROVIDER_DUPLICATE',
  /** 视觉编码选项、比例尺定义域/值域/阈值或求值契约不合法 */
  EncodingInvalid: 'TABLE_ENCODING_INVALID',
  /** 表格结构类型、保留类型或数据源绑定不合法 */
  StructureInvalid: 'TABLE_STRUCTURE_INVALID',
  /** 表格主题定义解析失败 */
  ThemeInvalid: 'TABLE_THEME_INVALID',
  /** 表格轨道、边框、跨度或布局不变量不合法 */
  LayoutInvalid: 'TABLE_LAYOUT_INVALID',
} as const;

/** Table 稳定错误码 */
export type RetikzTableErrorCode = ValueOf<typeof RetikzTableErrorCode>;

/** Table 校验失败中的单条结构化问题 */
export type RetikzTableErrorIssue = Readonly<{
  /** 相对于 `IRTable` 或局部配置的出错属性路径 */
  path: PropertyPath;
  /** 面向调用方的单条校验失败说明 */
  message: string;
}>;

/** Table 运行时错误的结构化详情 */
export type RetikzTableErrorDetails = Readonly<{
  /** 相对于 `IRTable` 根的出错属性路径 */
  path?: PropertyPath;
  /** 相关 provider / 比例尺 / 格式化器 / 呈现器 / 结构 / 主题注册名 */
  providerKey?: string;
  /** 当前可用的合法注册名列表 */
  available?: ReadonlyArray<string>;
  /** 期望的约束、契约或输入类型说明 */
  expected?: string;
  /** 实际接收到的非法值 */
  received?: unknown;
  /** 二阶段 Schema 校验失败时的细粒度问题列表 */
  issues?: ReadonlyArray<RetikzTableErrorIssue>;
  [key: string]: unknown;
}>;

/** Table 运行时错误的结构化构造参数 */
export type RetikzTableErrorOptions = Readonly<{
  /** 稳定错误码 */
  code: RetikzTableErrorCode;
  /** 面向调用方的错误消息；省略时回退为 `code` */
  message?: string;
  /** 失败上下文的结构化详情；省略时为空对象 */
  details?: RetikzTableErrorDetails;
  /** 导致当前错误的原始异常或值 */
  cause?: unknown;
}>;

type RetikzTableErrorCauseOptions = Readonly<Pick<RetikzTableErrorOptions, 'cause'>>;

const EMPTY_DETAILS: RetikzTableErrorDetails = Object.freeze({});

/** Table 统一的结构化运行时错误 */
export class RetikzTableError extends RetikzError<RetikzTableErrorCode, RetikzTableErrorDetails> {
  /**
   * 使用默认错误码创建 Table 错误
   * @param message 面向调用方的错误消息
   * @param options 可选的原始异常原因配置
   */
  constructor(message: string, options?: RetikzTableErrorCauseOptions);
  /**
   * 使用结构化参数创建 Table 错误
   * @param options 包含错误码与可选消息、详情和原始原因的参数对象
   */
  constructor(options: RetikzTableErrorOptions);
  constructor(optionsOrMessage: RetikzTableErrorOptions | string, causeOptions: RetikzTableErrorCauseOptions = {}) {
    const options: RetikzTableErrorOptions =
      typeof optionsOrMessage === 'string'
        ? {
            code: RetikzTableErrorCode.Default,
            message: optionsOrMessage,
            details: { message: optionsOrMessage },
            ...causeOptions,
          }
        : optionsOrMessage;
    super({
      code: options.code,
      message: options.message ?? options.code,
      details: options.details ?? EMPTY_DETAILS,
      cause: options.cause,
    });
  }
}
