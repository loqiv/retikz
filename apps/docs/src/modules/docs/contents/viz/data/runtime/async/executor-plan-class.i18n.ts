export const executorPlanClassI18n = {
  zh: {
    planDesc: '预检通过后固化的不可变阶段计划；可对同模型输入多次 bind',
    execDesc: '实现公开 DataTransformExecution 句柄；仅依赖只读计划视图，首次 execute 即消耗执行权',
    edgeBind: '每次 bind 新建',
  },
  en: {
    planDesc: 'Immutable stage plan fixed after prepare; reusable across matching inputs via bind',
    execDesc: 'Implements public DataTransformExecution; depends only on readonly plan view, consumed on first execute',
    edgeBind: 'Creates per bind',
  },
} as const;
