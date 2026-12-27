import { RetikzRenderError, RetikzRenderErrorCode } from '../../../error';
import type { CanvasAnimationState } from './timeline';

type CanvasAnimationSetupFailure = {
  cause: unknown;
  state: CanvasAnimationState;
};

type CanvasAnimationCommitRecoveryFailure = {
  cause: unknown;
  retryRollback: () => void;
};

type CanvasVisibilitySetupFailure = {
  cause: unknown;
};

const canvasAnimationSetupFailures = new WeakMap<RetikzRenderError, CanvasAnimationSetupFailure>();
const canvasAnimationCommitRecoveryFailures = new WeakMap<RetikzRenderError, CanvasAnimationCommitRecoveryFailure>();
const canvasVisibilitySetupFailures = new WeakMap<RetikzRenderError, CanvasVisibilitySetupFailure>();

/** 创建 Canvas 动画初始化与清理双重失败错误，并附加可重试状态 */
export const createCanvasAnimationSetupError = (
  cause: unknown,
  cleanupCause: unknown,
  state: CanvasAnimationState,
): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.CanvasAnimationSetupFailed,
    message: 'Canvas animation setup and cleanup failed',
    details: { cleanupCause },
    cause,
  });
  canvasAnimationSetupFailures.set(error, { cause, state });
  return error;
};

/** 创建 Canvas 动画时钟替换与回滚双重失败错误，并附加回滚重试回调 */
export const createCanvasAnimationCommitRecoveryError = (
  cause: unknown,
  rollbackCause: unknown,
  retryRollback: () => void,
): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.CanvasAnimationCommitRecoveryFailed,
    message: 'Canvas animation clock replacement and recovery failed',
    details: { rollbackCause },
    cause,
  });
  canvasAnimationCommitRecoveryFailures.set(error, { cause, retryRollback });
  return error;
};

/** 从 Canvas 动画初始化双重失败中提取原始错误与待重试释放状态 */
export const recoverCanvasAnimationSetupFailure = (cause: unknown): CanvasAnimationSetupFailure | undefined =>
  !(cause instanceof RetikzRenderError) ? undefined : canvasAnimationSetupFailures.get(cause);

/** 从 Canvas 动画时钟提交双重失败中提取原始错误与回滚重试回调 */
export const recoverCanvasAnimationCommitFailure = (cause: unknown): CanvasAnimationCommitRecoveryFailure | undefined =>
  !(cause instanceof RetikzRenderError) ? undefined : canvasAnimationCommitRecoveryFailures.get(cause);

/** 创建 Canvas 可见性监听注册与初次清理双重失败错误 */
export const createCanvasVisibilitySetupError = (cause: unknown, cleanupCause: unknown): RetikzRenderError => {
  const error = new RetikzRenderError({
    code: RetikzRenderErrorCode.CanvasVisibilitySetupFailed,
    message: 'Canvas visibility setup and cleanup failed',
    details: { cleanupCause },
    cause,
  });
  canvasVisibilitySetupFailures.set(error, { cause });
  return error;
};

/** 若异常为可见性监听初始化双重失败则解包其中的原始错误 */
export const unwrapCanvasVisibilitySetupCause = (cause: unknown): unknown =>
  cause instanceof RetikzRenderError ? (canvasVisibilitySetupFailures.get(cause)?.cause ?? cause) : cause;
