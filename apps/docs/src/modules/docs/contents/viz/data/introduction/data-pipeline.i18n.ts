import type { Lang } from '@/i18n';

/** 简介页数据流转图的双语文案 */
export const dataPipelineI18n: Record<
  Lang,
  Readonly<{
    inputsGroup: string;
    rules: readonly [string, string];
    extensions: readonly [string, string];
    raw: readonly [string, string];
    prepare: readonly [string, string];
    result: readonly [string, string];
    scalar: readonly [string, string];
    scale: readonly [string, string];
    consumers: readonly [string, string];
  }>
> = {
  zh: {
    inputsGroup: '规则与扩展',
    rules: ['JSON 规则', '字段模型 · 格式 · 变换'],
    extensions: ['运行时扩展', '自定义定义 · 外部引擎'],
    raw: ['原始数据', '接口 · 文件 · 嵌套对象'],
    prepare: ['解析与变换', '类型归一 · 校验 · 汇总'],
    result: ['规范化结果', '标准行 · 字段模型 · 溯源'],
    scalar: ['单个标量值', '数值 · 日期 · 类别'],
    scale: ['独立比例尺', '直接映射到目标范围'],
    consumers: ['下游消费', 'Plot · Table · 业务代码'],
  },
  en: {
    inputsGroup: 'Rules & extensions',
    rules: ['JSON rules', 'model · format · transforms'],
    extensions: ['Runtime extensions', 'custom defs · external engine'],
    raw: ['Raw rows', 'APIs · files · nested objects'],
    prepare: ['Parse & transform', 'coerce · validate · aggregate'],
    result: ['Prepared result', 'canonical rows · model · lineage'],
    scalar: ['Single values', 'numbers · dates · categories'],
    scale: ['Standalone scale', 'direct value mapping'],
    consumers: ['Consumers', 'Plot · Table · app logic'],
  },
};
