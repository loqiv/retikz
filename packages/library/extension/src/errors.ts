import type { RetikzErrorOptions, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** 扩展包用于区分错误类别的结构化错误码常量 */
export const RetikzExtensionErrorCode = {
  /** 扩展几何计算输入无效，例如边界留白导致非正尺寸或形状轮廓计算产生非有限值 */
  GeometryInvalid: 'EXTENSION_GEOMETRY_INVALID',
  /** 扩展编译管线的内部不变量被破坏 */
  PipelineInvariant: 'EXTENSION_PIPELINE_INVARIANT',
  /** 扩展参数 Schema 定义或校验结果违反内部不变量 */
  SchemaInvariant: 'EXTENSION_SCHEMA_INVARIANT',
} as const;

/** 扩展包结构化错误码联合类型 */
export type RetikzExtensionErrorCode = ValueOf<typeof RetikzExtensionErrorCode>;

/** 构造 `RetikzExtensionError` 所需的错误码、消息与诊断详情参数 */
export type RetikzExtensionErrorOptions = RetikzErrorOptions<RetikzExtensionErrorCode>;

/** 扩展包在参数校验、几何计算、解析与编译下沉阶段抛出的结构化错误 */
export class RetikzExtensionError extends RetikzError<RetikzExtensionErrorCode> {
  /**
   * 创建扩展包结构化错误实例
   * @param options 错误码、可读错误消息及可选上下文详情
   */
  constructor(options: RetikzExtensionErrorOptions) {
    super(options);
  }
}
