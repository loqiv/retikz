export const scaleResolveFlowI18n = {
  zh: {
    op: ['比例尺声明与上下文', 'IRDataScaleOperation + ScaleResolveContext'],
    reg: ['比例尺定义注册表', 'resolveScaleRegistry（只读缓存）'],
    entry: ['入口解析与参数收窄', 'resolveScale（合并 domain/range + paramsSchema.parse）'],
    cont: ['连续与时间家族', 'linear / log / pow / sqrt / time ...'],
    disc: ['离散与分档家族', 'ordinal / band / point / quantize ...'],
    grad: ['渐变家族', 'sequential / diverging'],
    guard: ['异常隔离与递归保护', 'protectScaleResolution（包装方法、getter 与 rebuild）'],
    res: ['独立数学映射对象', 'ScaleResolution（rebuild 克隆副本，不改原实例）'],
  },
  en: {
    op: ['Operation & resolve context', 'IRDataScaleOperation + ScaleResolveContext'],
    reg: ['Scale definition registry', 'resolveScaleRegistry (cached readonly)'],
    entry: ['Entry & parameter parsing', 'resolveScale (merge domain/range + paramsSchema.parse)'],
    cont: ['Continuous & time', 'linear / log / pow / sqrt / time ...'],
    disc: ['Discrete & binning', 'ordinal / band / point / quantize ...'],
    grad: ['Gradient', 'sequential / diverging'],
    guard: ['Error isolation wrapper', 'protectScaleResolution (methods, getters & rebuild)'],
    res: ['Pure-math scale object', 'ScaleResolution (rebuild clones without mutating)'],
  },
} as const;
