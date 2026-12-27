import type { RetikzError } from './error';
import { RetikzFoundationError, RetikzFoundationErrorCode } from './error';

const NON_WHITESPACE_PATTERN = /\S/u;

/**
 * 断言字符串非空且包含非空白字符
 * @param value 待检查的字符串
 * @param label 错误消息中的字段名称
 * @throws 校验失败时抛出 `RetikzFoundationError`
 */
export function assertNonEmptyString(value: string, label: string): void;
/**
 * 断言字符串非空且包含非空白字符
 * @param value 待检查的字符串
 * @param createOwnerError 校验失败时调用的自定义错误工厂
 * @throws 校验失败时抛出 `createOwnerError` 返回的错误
 */
export function assertNonEmptyString(value: string, createOwnerError: () => RetikzError): void;
export function assertNonEmptyString(value: string, labelOrCreateError: string | (() => RetikzError)): void {
  if (!NON_WHITESPACE_PATTERN.test(value)) {
    if (typeof labelOrCreateError === 'function') throw labelOrCreateError();

    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.NonEmptyStringRequired,
      message: `${labelOrCreateError} must be a non-empty string.`,
      details: { label: labelOrCreateError, value },
      cause: value,
    });
  }
}

/**
 * 断言数值为严格大于 0 的有限数
 * @param value 待检查的数值
 * @param label 错误消息中的字段名称
 * @throws 校验失败时抛出 `RetikzFoundationError`
 */
export function assertPositiveNumber(value: number, label: string): void;
/**
 * 断言数值为严格大于 0 的有限数
 * @param value 待检查的数值
 * @param createOwnerError 校验失败时调用的自定义错误工厂
 * @throws 校验失败时抛出 `createOwnerError` 返回的错误
 */
export function assertPositiveNumber(value: number, createOwnerError: () => RetikzError): void;
export function assertPositiveNumber(value: number, labelOrCreateError: string | (() => RetikzError)): void {
  if (!Number.isFinite(value) || value <= 0) {
    if (typeof labelOrCreateError === 'function') throw labelOrCreateError();

    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.PositiveNumberRequired,
      message: `${labelOrCreateError} must be a positive finite number.`,
      details: { label: labelOrCreateError, value },
      cause: value,
    });
  }
}
