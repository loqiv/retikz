export const lineageImportFlowI18n = {
  zh: {
    local: ['本地阶段事件', '仅新增 · 跳过前缀扫描'],
    ext: ['外部 Provider 事件', '可能回传历史前缀'],
    dedup: ['前缀结构去重', 'isLineageEventEqual'],
    sanitize: ['净化与白名单裁剪', 'importDataLineageEvents'],
    rules: ['请求级安全开关', 'fields 白名单 · maxIndices'],
    emit: ['双路事件分发', 'sink / retainEvents'],
  },
  en: {
    local: ['Local stage events', 'New only · skips dedup'],
    ext: ['External provider events', 'May echo history prefix'],
    dedup: ['Prefix dedup', 'isLineageEventEqual'],
    sanitize: ['Sanitize & whitelist', 'importDataLineageEvents'],
    rules: ['Request guardrails', 'fields whitelist · maxIndices'],
    emit: ['Dual delivery', 'sink / retainEvents'],
  },
} as const;
