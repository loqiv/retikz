/** 判断动态值是否为普通对象 */
const isPlainObject = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

/** 对运行时数据做结构相等性比较；函数与非普通对象按引用相等比较 */
export const isRuntimeStructurallyEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;

    for (let index = 0; index < left.length; index += 1) {
      const leftHasValue = index in left;
      if (leftHasValue !== index in right) return false;
      if (leftHasValue && !isRuntimeStructurallyEqual(left[index], right[index])) return false;
    }

    return true;
  }

  if (!isPlainObject(left) || !isPlainObject(right)) return false;

  const leftKeys = Reflect.ownKeys(left);
  const rightKeys = Reflect.ownKeys(right);
  if (leftKeys.length !== rightKeys.length || leftKeys.some(key => !rightKeys.includes(key))) return false;

  return leftKeys.every(key => isRuntimeStructurallyEqual(Reflect.get(left, key), Reflect.get(right, key)));
};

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
