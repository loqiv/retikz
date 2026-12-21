export const resolutionPipelineI18n = {
  zh: {
    decls: ['原始声明链', 'Declaration[]'],
    pass1: ['第一遍：Schema 收窄', '查表校验 · 补默认值'],
    trReg: ['变换定义表', 'transformRegistry'],
    pass2: ['第二遍：逐阶段推演', '查输入 · 收算子 · 推 model'],
    opReg: ['初始模型与算子表', 'inputModel + OpDefs'],
    result: ['语义执行计划', 'DataTransformResolution'],
  },
  en: {
    decls: ['Raw declarations', 'Declaration[]'],
    pass1: ['Pass 1: Schema narrow', 'Lookup · parse · defaults'],
    trReg: ['Transform registry', 'transformRegistry'],
    pass2: ['Pass 2: Stage loop', 'Check · ops · advance model'],
    opReg: ['Initial model & op defs', 'inputModel + OpDefs'],
    result: ['Semantic plan', 'DataTransformResolution'],
  },
} as const;
