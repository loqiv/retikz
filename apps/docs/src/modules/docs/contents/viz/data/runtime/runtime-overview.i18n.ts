export const runtimeOverviewI18n = {
  zh: {
    plan: ['共享语义计划', 'DataTransformResolution'],
    sync: ['同步执行管线', 'applyDataTransforms · 纯本地同步'],
    async: ['异步执行调度', 'prepare → bind → execute · 支持下推'],
    prov: ['溯源与血缘（按需开启）', 'Symbol 标记 · LineageRecorder'],
    out: ['已校验输出结果', 'DataTransformResult / DataView'],
  },
  en: {
    plan: ['Shared semantic plan', 'DataTransformResolution'],
    sync: ['Sync pipeline', 'applyDataTransforms · local sync'],
    async: ['Async executor', 'prepare → bind → execute · pushdown'],
    prov: ['Provenance & lineage (opt-in)', 'Symbol tags · LineageRecorder'],
    out: ['Validated output', 'DataTransformResult / DataView'],
  },
} as const;
