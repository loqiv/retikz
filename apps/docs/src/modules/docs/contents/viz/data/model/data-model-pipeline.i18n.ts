import type { Lang } from '@/i18n';

/** 数据模型流程图的双语文案 */
export const dataModelPipelineI18n: Record<
  Lang,
  Readonly<{
    contract: readonly [string, string];
    rows: readonly [string, string];
    canonical: readonly [string, string];
    consumers: readonly [string, string];
  }>
> = {
  zh: {
    contract: ['字段契约', '字段名 · 类型 · 格式 · 顺序'],
    rows: ['外部数据行', '接口 · 文件 · 数据库'],
    canonical: ['规范化行', '逻辑字段 · 标准值'],
    consumers: ['后续处理', '数据变换 · 消费模块'],
  },
  en: {
    contract: ['Field contract', 'name · type · format · order'],
    rows: ['External rows', 'APIs · files · databases'],
    canonical: ['Canonical rows', 'logical fields · values'],
    consumers: ['Downstream use', 'transforms · consumer modules'],
  },
};
