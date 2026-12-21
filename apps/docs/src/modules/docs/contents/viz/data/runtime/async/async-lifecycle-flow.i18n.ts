export const asyncLifecycleFlowI18n = {
  zh: {
    prepare: ['1. 能力预检（prepare）', '合并策略 · 逐阶段路由'],
    policy: ['执行策略与提供者', 'mergeDataExecution · Providers'],
    plan: ['固定执行计划', 'PreparedTransformPlan'],
    bind: ['2. 输入绑定（bind）', '核对句柄 · 模型 · 溯源'],
    exec: ['3. 一次性执行（execute）', '延迟物化 → DataTransformResult'],
  },
  en: {
    prepare: ['1. Preflight (prepare)', 'Merge policy · stage route'],
    policy: ['Policy & providers', 'mergeDataExecution · Providers'],
    plan: ['Fixed stage plan', 'PreparedTransformPlan'],
    bind: ['2. Input bind (bind)', 'Check handle · model · tags'],
    exec: ['3. One-shot (execute)', 'Materialize → DataTransformResult'],
  },
} as const;
