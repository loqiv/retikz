export const gradientPrecedenceFlowI18n = {
  zh: {
    domain: ['确定数值域', '显式域须严格递增；省略时由样本推断（可能退化为 high===low）'],
    pRange: ['1. 显式 range（最高优先）', '直接线性插值并钳位；忽略 scheme'],
    pScheme: ['2. 命名 scheme（次优先）', '查 context.interpolators，未命中立即抛错'],
    pDefault: ['3. 宿主 defaultRange（兜底）', '按端点线性插值并钳位；三者皆无则抛错'],
    eval: ['标量映射与退化保护', '插值器路径：high===low→0.5；diverging 按 ≤low / ≥high / 分段防护'],
  },
  en: {
    domain: ['Resolve numeric domain', 'Explicit: strictly increasing; inferred: may degenerate (high===low)'],
    pRange: ['1. Explicit range (highest)', 'Clamped linear interpolation; ignores scheme'],
    pScheme: ['2. Named scheme (second)', 'Lookup in context.interpolators; throws if missing'],
    pDefault: ['3. Host defaultRange (fallback)', 'Clamped linear endpoints; throws if all missing'],
    eval: [
      'Scalar mapping & degenerate guards',
      'Interpolator: high===low→0.5; diverging checks ≤low / ≥high / segments',
    ],
  },
} as const;
