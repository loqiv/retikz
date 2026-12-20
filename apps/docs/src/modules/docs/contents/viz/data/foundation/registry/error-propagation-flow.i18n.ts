export const errorPropagationFlowI18n = {
  zh: {
    inner: ['底层领域错误', 'RetikzDataError（如 RegressionNotApplicable）'],
    boundary: ['领域边界包装', '已知错误透传 code + 详情；未知异常收口为 Default'],
    stage: ['外层阶段包装', '叠加 operationIndex + cause，继续保留 code'],
    caller: ['宿主 / 调用方捕获', '按 instanceof 与 error.code 分支'],
    thirdParty: ['第三方 / Zod / 回调异常', 'ZodError、自定义解析器或 Provider 抛出'],
  },
  en: {
    inner: ['Inner domain error', 'RetikzDataError (e.g. RegressionNotApplicable)'],
    boundary: ['Domain boundary wrapper', 'Preserve known code/details; wrap unknown as Default'],
    stage: ['Outer stage wrapper', 'Add operationIndex + cause, keep code'],
    caller: ['Host / caller catch', 'Branch on instanceof & error.code'],
    thirdParty: ['Third-party / Zod / callback', 'ZodError, user callback, or provider throw'],
  },
} as const;
