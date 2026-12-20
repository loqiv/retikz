import { RetikzError } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';

/** Reconciler 包稳定错误码 */
export const RetikzReconcilerErrorCode = {
  /** 未分类错误 */
  Default: 'RECONCILER_ERROR',
  /** 编译或结果装配失败 */
  Compile: 'RECONCILER_COMPILE_ERROR',
  /** 输入契约无效 */
  Contract: 'RECONCILER_CONTRACT_ERROR',
  /** JSON 捕获失败 */
  Json: 'RECONCILER_JSON_ERROR',
} as const;

/** Reconciler 包稳定错误码取值 */
export type RetikzReconcilerErrorCode = ValueOf<typeof RetikzReconcilerErrorCode>;

type RetikzReconcilerErrorDetailsField<
  TCode extends RetikzReconcilerErrorCode,
  TDetails extends Readonly<Record<string, unknown>>,
> =
  Readonly<{ code: TCode }> extends TDetails
    ? {
        /** 失败上下文的结构化详情 */
        readonly details?: TDetails;
      }
    : {
        /** 失败上下文的结构化详情 */
        readonly details: TDetails;
      };

/**
 * Reconciler 包错误的结构化构造参数
 * @template TCode 错误码的字面量类型，默认为 `RetikzReconcilerErrorCode`
 * @template TDetails 随错误携带的结构化详情类型，默认为只读字符串键值记录；默认详情 `{ code }` 不满足该类型时必须提供 `details`
 */
export type RetikzReconcilerErrorOptions<
  TCode extends RetikzReconcilerErrorCode = RetikzReconcilerErrorCode,
  TDetails extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> = Readonly<{
  /** 稳定错误码 */
  code: TCode;
  /** 面向调用方的错误消息 */
  message: string;
  /** 导致当前失败的原始异常或值 */
  cause?: unknown;
}> &
  RetikzReconcilerErrorDetailsField<TCode, TDetails>;

type RetikzReconcilerErrorCauseOptions<
  TCode extends RetikzReconcilerErrorCode,
  TDetails extends Readonly<Record<string, unknown>>,
> = Readonly<{
  /** 导致当前失败的原始异常或值 */
  cause?: unknown;
}> &
  RetikzReconcilerErrorDetailsField<TCode, TDetails>;

/**
 * Reconciler 包统一的结构化错误
 * @template TCode 错误码的字面量类型，默认为 `RetikzReconcilerErrorCode`
 * @template TDetails 随错误携带的结构化详情类型，默认为只读字符串键值记录
 */
export class RetikzReconcilerError<
  TCode extends RetikzReconcilerErrorCode = RetikzReconcilerErrorCode,
  TDetails extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> extends RetikzError<TCode, TDetails> {
  /**
   * 使用默认错误码与默认详情创建 Reconciler 错误
   * @description 仅当 `TCode` 接受默认错误码且 `TDetails` 接受默认详情 `{ code }` 时可用；否则必须传入完整结构化参数
   * @param args 面向调用方的错误消息，或完整结构化构造参数
   */
  constructor(
    ...args: typeof RetikzReconcilerErrorCode.Default extends TCode
      ? Readonly<{ code: typeof RetikzReconcilerErrorCode.Default }> extends TDetails
        ? [message: string]
        : [options: RetikzReconcilerErrorOptions<TCode, TDetails>]
      : [options: RetikzReconcilerErrorOptions<TCode, TDetails>]
  );
  /**
   * 使用结构化参数创建 Reconciler 错误
   * @param options 错误码、消息、详情与可选的原始原因
   */
  constructor(options: RetikzReconcilerErrorOptions<TCode, TDetails>);
  /**
   * 使用显式错误码与消息创建 Reconciler 错误
   * @description 当默认详情 `{ code }` 不满足 `TDetails` 时，必须通过第三个参数传入 `details`
   * @param args 错误码、消息以及可选或必填的详情与原始原因
   */
  constructor(
    ...args: Readonly<{ code: TCode }> extends TDetails
      ? [code: TCode, message: string, options?: RetikzReconcilerErrorCauseOptions<TCode, TDetails>]
      : [code: TCode, message: string, options: RetikzReconcilerErrorCauseOptions<TCode, TDetails>]
  );
  constructor(
    optionsOrMessageOrCode: RetikzReconcilerErrorOptions<TCode, TDetails> | string,
    message?: string,
    causeOptions?: RetikzReconcilerErrorCauseOptions<TCode, TDetails>,
  ) {
    const resolvedCauseOptions = causeOptions;
    const options =
      typeof optionsOrMessageOrCode !== 'string'
        ? (optionsOrMessageOrCode as { code: TCode; message: string; details?: TDetails; cause?: unknown })
        : message === undefined
          ? { code: RetikzReconcilerErrorCode.Default as TCode, message: optionsOrMessageOrCode }
          : {
              code: optionsOrMessageOrCode as TCode,
              message,
              details: resolvedCauseOptions?.details,
              cause: resolvedCauseOptions?.cause,
            };
    super({
      code: options.code,
      message: options.message,
      details: options.details ?? (Object.freeze({ code: options.code }) as unknown as TDetails),
      cause: options.cause,
    });
  }
}
