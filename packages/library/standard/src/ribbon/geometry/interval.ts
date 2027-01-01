/** 在允许的起点范围内找最后一个不大于目标弧长的结点，接缝归后段 */
export const intervalAt = <T>(
  items: ReadonlyArray<T>,
  distance: number,
  startOf: (item: T) => number,
  last = items.length - 1,
): number => {
  let low = 0;
  let high = last;
  while (low < high) {
    const mid = (low + high + 1) >>> 1;
    if (startOf(items[mid]) <= distance) low = mid;
    else high = mid - 1;
  }
  return low;
};
