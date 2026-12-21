export const syncPipelineFlowI18n = {
  zh: {
    input: ['输入视图准备', '裸行由 describeRows 推导 model'],
    check: ['上下文与实现预检', '双通道互斥 · 引用身份校验'],
    run: ['逐阶段同步执行', '中间阶段校验 · sort 免复检'],
    ingest: ['终态入库与输出', 'DataView 或解包 rows'],
  },
  en: {
    input: ['Input view prep', 'Bare rows infer model via describeRows'],
    check: ['Context & impl preflight', 'No dual channel · === identity'],
    run: ['Per-stage sync loop', 'Mid-stage check · sort fast path'],
    ingest: ['Final ingest & output', 'DataView or unwrapped rows'],
  },
} as const;
