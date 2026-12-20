export const dataStatePipelineI18n = {
  zh: {
    raw: ['原始输入', 'RawRows + IRDataModel'],
    view: ['规范视图', 'DataView (FieldModel)'],
    plan: ['语义计划', 'DataTransformResolution'],
    result: ['执行结果', 'DataTransformResult'],
    formatOrder: ['格式注册表与解析器', 'Format / Resolver / fieldMap'],
    transformReg: ['变换与算子定义', 'Definition Registries'],
    engine: ['本地实现或外部引擎', 'Sync Impl / Provider'],
  },
  en: {
    raw: ['Raw input', 'RawRows + IRDataModel'],
    view: ['Canonical view', 'DataView (FieldModel)'],
    plan: ['Semantic plan', 'DataTransformResolution'],
    result: ['Final output', 'DataTransformResult'],
    formatOrder: ['Formats & field resolvers', 'Format / Resolver / fieldMap'],
    transformReg: ['Transform & operator defs', 'Definition Registries'],
    engine: ['Local impl or external', 'Sync Impl / Provider'],
  },
} as const;
