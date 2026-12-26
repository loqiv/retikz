import type { PropertyPath, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** Plot 包稳定错误码 */
export const RetikzPlotErrorCode = {
  /** 未被更精确分类覆盖的 Plot 错误 */
  Default: 'PLOT_ERROR',
  /** 引用了未注册的比例尺、坐标系、通道、位置调整、主题或视图 */
  ProviderUnknown: 'PLOT_PROVIDER_UNKNOWN',
  /** 注册了重复或与内置项冲突的扩展定义或视图标识 */
  ProviderDuplicate: 'PLOT_PROVIDER_DUPLICATE',
  /** 图元缺少当前坐标系要求的位置角色编码 */
  MissingRequiredRole: 'PLOT_MISSING_REQUIRED_ROLE',
  /** 引用了当前坐标系不支持的位置角色或引导维度 */
  UnsupportedRole: 'PLOT_UNSUPPORTED_ROLE',
  /** 比例尺或通道与数据字段测量类型不兼容 */
  IncompatibleFieldType: 'PLOT_INCOMPATIBLE_FIELD_TYPE',
  /** 比例尺配置、位置策略或域留白不合法 */
  ScaleInvalid: 'PLOT_SCALE_INVALID',
  /** 通道声明、宿主绑定或引用不合法 */
  ChannelInvalid: 'PLOT_CHANNEL_INVALID',
  /** 坐标轴、网格、刻度或图例引导配置不合法 */
  GuideInvalid: 'PLOT_GUIDE_INVALID',
  /** 视图排列、分面、尺寸或布局约束不合法 */
  LayoutInvalid: 'PLOT_LAYOUT_INVALID',
} as const;

/** Plot 包稳定错误码取值 */
export type RetikzPlotErrorCode = ValueOf<typeof RetikzPlotErrorCode>;

/** Plot 包结构化错误详情 */
export type RetikzPlotErrorDetails = Readonly<{
  /** 相对于 `IRPlot` 根的出错属性路径 */
  path?: PropertyPath;
  /** 相关 provider / 比例尺 / 坐标系 / 通道 / 主题注册名 */
  providerKey?: string;
  /** 当前可用的合法注册名或角色列表 */
  available?: ReadonlyArray<string>;
  /** 期望的约束、契约或输入类型说明 */
  expected?: string;
  /** 实际接收到的非法值 */
  received?: unknown;
  /** 出错的位置角色名 */
  role?: string;
  /** 出错的视觉通道名 */
  channel?: string;
  /** 出错的比例尺名称 */
  scaleName?: string;
  [key: string]: unknown;
}>;

/** Plot 包运行时错误的可选构造参数 */
export type RetikzPlotErrorOptions = Readonly<{
  /**
   * 细分稳定错误码
   * @default RetikzPlotErrorCode.Default
   */
  code?: RetikzPlotErrorCode;
  /** 面向调用方与自愈诊断的结构化详情 */
  details?: RetikzPlotErrorDetails;
  /** 导致当前错误的原始异常或值 */
  cause?: unknown;
}>;

const EMPTY_DETAILS: RetikzPlotErrorDetails = Object.freeze({});

/** Plot 包统一的结构化领域错误 */
export class RetikzPlotError extends RetikzError<RetikzPlotErrorCode, RetikzPlotErrorDetails> {
  /**
   * 创建保留错误码、消息、详情与原因的 Plot 错误
   * @param message 错误消息
   * @param options 可选构造参数，可传入细分错误码 `code`、结构化 `details` 与原始异常 `cause`
   */
  constructor(message: string, options?: RetikzPlotErrorOptions) {
    super({
      code: options?.code ?? RetikzPlotErrorCode.Default,
      message,
      details: options?.details ?? EMPTY_DETAILS,
      cause: options?.cause,
    });
  }
}
