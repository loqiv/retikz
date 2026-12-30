import type { PropertyPath } from '@retikz/foundation';
import type { core as zodCore } from 'zod';

import type { CompileOccurrenceLocator } from '../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../error';

const layoutProbeRecoverableErrors = new WeakSet<object>();

const contractViolationErrors = new WeakSet<object>();

const additionalFatalProbeErrors = new WeakSet<object>();

/** 布局候选失败的原因及来源 */
export type LayoutProbeErrorDetails = {
  /** 失败原因 */
  detail: string;
  /** 触发失败的扩展定义名称 */
  providerKey?: string;
  /** 触发失败的编译实例位置 */
  occurrence?: CompileOccurrenceLocator;
  /** 触发失败的源 IR 字段路径 */
  irPath?: PropertyPath;
};

/** 布局试算中某个候选方案的失败，求解器可以放弃该候选并继续尝试 */
export type LayoutProbeRecoverableError = RetikzCoreError<
  typeof RetikzCoreErrorCode.CompileLayoutProbeRecoverable,
  LayoutProbeErrorDetails
>;

/** 创建可由布局试算捕获的候选失败，并登记错误对象以供识别 */
export const createLayoutProbeRecoverableError = (
  message: string,
  options: ErrorOptions & {
    detail?: string;
    providerKey?: string;
    occurrence?: CompileOccurrenceLocator;
    irPath?: PropertyPath;
  } = {},
): LayoutProbeRecoverableError => {
  const error = new RetikzCoreError({
    code: RetikzCoreErrorCode.CompileLayoutProbeRecoverable,
    message,
    details: {
      detail: options.detail ?? message,
      ...(options.providerKey === undefined ? {} : { providerKey: options.providerKey }),
      ...(options.occurrence === undefined ? {} : { occurrence: options.occurrence }),
      ...(options.irPath === undefined ? {} : { irPath: options.irPath }),
    },
    cause: options.cause,
  });
  layoutProbeRecoverableErrors.add(error);

  return error;
};

/** 创建扩展契约违规错误；布局试算遇到此错误时必须中止 */
export const createContractViolationError = (message: string, options?: ErrorOptions): RetikzCoreError => {
  const error = new RetikzCoreError({
    code: RetikzCoreErrorCode.ContractViolation,
    message,
    cause: options?.cause,
  });
  contractViolationErrors.add(error);

  return error;
};

/** 按登记的对象身份识别布局候选失败，不读取错误对象的属性 */
export const isLayoutProbeRecoverableError = (error: unknown): error is LayoutProbeRecoverableError =>
  error !== null && typeof error === 'object' && layoutProbeRecoverableErrors.has(error);

/** 按登记的对象身份识别扩展契约错误，不读取错误对象的属性 */
export const isContractViolationError = (error: unknown): error is RetikzCoreError =>
  error !== null && typeof error === 'object' && contractViolationErrors.has(error);

/** 登记必须中止布局试算的错误，禁止将其视为可放弃的候选失败 */
export const registerFatalProbeError = (error: object): void => {
  additionalFatalProbeErrors.add(error);
};

/** 判断错误是否必须中止布局试算，按已登记的对象身份识别，不访问对象属性或原型 */
export const isFatalProbeError = (error: unknown): boolean =>
  error !== null &&
  (typeof error === 'object' || typeof error === 'function') &&
  (contractViolationErrors.has(error) || additionalFatalProbeErrors.has(error));

/** 检查原型链是否包含 Error.prototype；原型读取失败或出现循环时返回 false */
const isOrdinaryError = (value: unknown): value is Error => {
  if (value === null || typeof value !== 'object') return false;

  const visited = new WeakSet<object>();

  try {
    let prototype: object | null = value;

    while (prototype !== null) {
      if (visited.has(prototype)) return false;

      visited.add(prototype);
      prototype = Object.getPrototypeOf(prototype);
      if (prototype === Error.prototype) return true;
    }
  } catch {
    return false;
  }

  return false;
};

/** 识别 Error 对象并安全读取消息，读取失败时仅保留识别结果 */
const readOrdinaryError = (thrown: unknown): { ordinary: boolean; message?: string } => {
  if (!isOrdinaryError(thrown)) return { ordinary: false };

  try {
    const message = Reflect.get(thrown, 'message');
    return typeof message === 'string' ? { ordinary: true, message } : { ordinary: true };
  } catch {
    return { ordinary: true };
  }
};

/** 读取 Error 对象的字符串消息，其余情况返回 fallback */
export const safeErrorMessage = (thrown: unknown, fallback: string): string => {
  const inspected = readOrdinaryError(thrown);
  return inspected.message ?? fallback;
};

/** 递归解包嵌套 `invalid_key` / `invalid_union` 后的精准诊断条目 */
export type UnwrappedZodIssue = Readonly<{
  issue: zodCore.$ZodIssue;
  path: ReadonlyArray<PropertyKey>;
}>;

const isDiscriminatorField = (key: PropertyKey): boolean => key === 'type' || key === 'kind';

const isRootTypeMismatch = (issue: zodCore.$ZodIssue): boolean => {
  if (issue.path.length === 0 && issue.code === 'invalid_type') return true;
  if (
    issue.path.length === 1 &&
    isDiscriminatorField(issue.path[0]) &&
    (issue.code === 'invalid_value' || issue.code === 'invalid_type' || issue.code === 'custom')
  ) {
    return true;
  }
  if (issue.code === 'invalid_union') {
    return (
      issue.errors.length > 0 && issue.errors.every(branch => branch.length > 0 && branch.every(isRootTypeMismatch))
    );
  }
  return false;
};

/** 递归解包嵌套 `invalid_key` / `invalid_union` 错误并累积完整路径，保留内置自愈 Token 拼写建议与精确子路径 */
export const unwrapZodIssue = (
  issue: zodCore.$ZodIssue,
  prefix: ReadonlyArray<PropertyKey> = [],
): UnwrappedZodIssue => {
  const currentPath = issue.path.length > 0 ? [...prefix, ...issue.path] : prefix;
  if (issue.code === 'invalid_key' && issue.issues.length > 0) {
    return unwrapZodIssue(issue.issues[0], currentPath);
  }
  if (issue.code === 'unrecognized_keys' && issue.keys.length > 0) {
    return { issue, path: [...currentPath, issue.keys[0]] };
  }
  if (issue.code !== 'invalid_union') {
    return { issue, path: currentPath };
  }

  const candidates: Array<UnwrappedZodIssue> = [];
  for (const branch of issue.errors) {
    if (branch.length === 0 || branch.every(isRootTypeMismatch)) continue;
    candidates.push(unwrapZodIssue(branch[0], currentPath));
  }

  if (candidates.length === 0) return { issue, path: currentPath };
  if (candidates.length === 1) return candidates[0];

  let best = candidates[0];
  for (let index = 1; index < candidates.length; index += 1) {
    const next = candidates[index];
    if (next.path.length > best.path.length) {
      best = next;
      continue;
    }
    if (next.path.length === best.path.length) {
      const nextConcrete = next.issue.code !== 'invalid_union';
      const bestConcrete = best.issue.code !== 'invalid_union';
      if (
        (nextConcrete && !bestConcrete) ||
        (nextConcrete && bestConcrete && next.issue.message.includes('Did you mean'))
      ) {
        best = next;
      }
    }
  }
  return best;
};

/** 将抛出的值转成诊断文字；无法安全读取的对象使用 fallback，避免诊断过程再次抛错 */
export const safeThrownDetail = (thrown: unknown, fallback = 'unknown thrown value'): string => {
  const inspected = readOrdinaryError(thrown);
  if (inspected.ordinary) return inspected.message ?? fallback;
  if (thrown !== null && (typeof thrown === 'object' || typeof thrown === 'function')) return fallback;

  try {
    return String(thrown);
  } catch {
    return fallback;
  }
};
