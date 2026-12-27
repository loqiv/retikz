/** 依次执行全部清理任务，全部尝试完成后重抛首个捕获的异常 */
export const runBestEffortCleanup = (cleanups: ReadonlyArray<() => void>): void => {
  let failed = false;
  let firstCause: unknown;

  for (const cleanup of cleanups) {
    try {
      cleanup();
    } catch (cause) {
      if (!failed) {
        failed = true;
        firstCause = cause;
      }
    }
  }

  if (failed) throw firstCause;
};

/** 跨提交周期保留释放失败对象的延迟清理队列 */
export class DisposableCleanupQueue<T extends Readonly<{ dispose: () => void }>> {
  private readonly pending = new Set<T>();

  /** 尝试释放对象；失败时保留到待重试队列 */
  dispose(item: T): void {
    try {
      item.dispose();
      this.pending.delete(item);
    } catch (cause) {
      this.pending.add(item);
      throw cause;
    }
  }

  /** 直接登记已确认初次释放失败的对象 */
  retain(item: T): void {
    this.pending.add(item);
  }

  /** 尽力重试队列中全部待释放对象 */
  disposePending(): void {
    runBestEffortCleanup([...this.pending].map(item => () => this.dispose(item)));
  }
}
