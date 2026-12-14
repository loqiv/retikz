/** 独立持有递增序号的 ID 分配器 */
export type IdAllocator = Readonly<{
  /** 返回下一个递增 ID，不回收已分配编号 */
  next: () => string;
}>;

/**
 * 创建使用固定前缀的实例级 ID 分配器
 * @description 每个实例独立从 0 开始递增，不使用全局状态；需要跨实例唯一时应传入互不重叠的前缀
 * @param prefix ID 前缀，其后自动拼接连字符；空前缀生成 `-0`、`-1` 等 ID
 * @returns 独立的只读 ID 分配器实例
 */
export const createIdAllocator = (prefix: string): IdAllocator => {
  let nextId = 0;
  return Object.freeze({ next: () => `${prefix}-${nextId++}` });
};

/**
 * 在指定集合之外查找首个可用的 ID
 * @description 候选 ID 已占用时依次尝试 `:1`、`:2` 等后缀。不修改占用集合，需要保留结果时由调用方登记
 * @param baseId 原样保留的候选 ID，已有后缀也视为名称的一部分
 * @param occupied 当前命名范围内已被占用的 ID
 * @returns 候选 ID 或追加数字后缀后的可用 ID
 */
export const resolveUniqueId = (baseId: string, occupied: ReadonlySet<string>): string => {
  let candidate = baseId;
  let suffix = 1;
  while (occupied.has(candidate)) {
    candidate = `${baseId}:${suffix}`;
    suffix += 1;
  }
  return candidate;
};
