export const normalizationPipelineI18n = {
  zh: {
    types: ['基础类型解析', 'resolveFieldTypes'],
    formats: ['格式类型与解析器', 'resolveFieldFormats'],
    resolver: ['动态解析器叠加', 'applyFieldResolver'],
    rows: ['按列归一化行', 'resolveDataRows'],
    view: ['封装只读视图', 'createDataView'],
    srcModel: ['声明模型、路径与抽样行', 'IRDataModel + fieldMap + ≤1000 rows'],
    srcFormat: ['格式注册表', 'formatRegistry'],
    srcResolver: ['宿主字段回调', 'resolveField'],
    srcMap: ['路径映射表', 'fieldMap'],
  },
  en: {
    types: ['Base field types', 'resolveFieldTypes'],
    formats: ['Format types & parsers', 'resolveFieldFormats'],
    resolver: ['Dynamic resolver overlay', 'applyFieldResolver'],
    rows: ['Columnar row coercion', 'resolveDataRows'],
    view: ['Readonly view', 'createDataView'],
    srcModel: ['Model, paths & samples', 'IRDataModel + fieldMap + ≤1000 rows'],
    srcFormat: ['Format registry', 'formatRegistry'],
    srcResolver: ['Host callback', 'resolveField'],
    srcMap: ['Path map', 'fieldMap'],
  },
} as const;
