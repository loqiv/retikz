export const categoryOrderFlowI18n = {
  zh: {
    infer: ['提取观测类别', 'inferCategoryDomain (首次出现去重)'],
    explicit: ['显式数组分支', 'Set 去重 + 追加未列出余项'],
    shortcut: ['零拷贝短路', 'appearance 或类别数 ≤ 1'],
    prepare: ['预计算比较上下文', 'prepareCategoryComparator'],
    sort: ['浅拷贝排序与守卫', '拦截抛错与非有限返回值'],
    reg: ['排序注册表', 'orderRegistry'],
  },
  en: {
    infer: ['Extract observed values', 'inferCategoryDomain (first-seen dedupe)'],
    explicit: ['Explicit array branch', 'Set dedupe + append unseen'],
    shortcut: ['Zero-copy shortcut', 'appearance or length ≤ 1'],
    prepare: ['Precompute comparator', 'prepareCategoryComparator'],
    sort: ['Copy sort & guard', 'Catch throws & non-finite'],
    reg: ['Order registry', 'orderRegistry'],
  },
} as const;
