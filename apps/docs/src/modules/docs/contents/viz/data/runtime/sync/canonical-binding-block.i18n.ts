export const canonicalBindingBlockI18n = {
  zh: {
    fnDesc: '统一校验规范结果（result）与原生源（source）输入绑定，拒绝源 format 并剥离旧溯源标记',
    bodyTitle: 'Body (branches)',
    bodyFoot: '原始行绑定（kind: "rows"）走字段归一化，不经过此函数',
    sFormat: '若 model 含 format 字段 → 立即抛 RetikzDataError',
    sSource: 'kind: "source" → 必须提供完整 model，原样封装源句柄',
    sResult: 'kind: "result" → 校验模型与值域，经 copyRowWithoutSourceIndices 剥离旧 Symbol',
    outDesc: '传给执行器预检与运行阶段的统一输入联合成员',
    outSource: '首阶段原生源句柄 + 完整 FieldModel',
    outResult: '已剥离上游 Symbol 的规范行 + FieldModel + 可选 lineage',
    edgeNorm: '统一输出',
  },
  en: {
    fnDesc:
      'Validates canonical result and native source bindings, rejects source formats, and strips stale provenance',
    bodyTitle: 'Body (branches)',
    bodyFoot: 'Raw row bindings (kind: "rows") go through field normalization instead',
    sFormat: 'If model declares format → throw RetikzDataError immediately',
    sSource: 'kind: "source" → require explicit complete model and wrap handle',
    sResult: 'kind: "result" → validate model/values and strip Symbols via copyRowWithoutSourceIndices',
    outDesc: 'Unified stage input union consumed by prepare and execute',
    outSource: 'First-stage native source handle + complete FieldModel',
    outResult: 'Symbol-stripped canonical rows + FieldModel + optional lineage',
    edgeNorm: 'Normalizes to',
  },
} as const;
