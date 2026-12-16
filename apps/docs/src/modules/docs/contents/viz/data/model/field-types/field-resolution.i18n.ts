import type { Lang } from '@/i18n';

/** 字段声明解析流程的双语节点文案 */
export const fieldResolutionI18n: Record<
  Lang,
  Readonly<{
    ruleGroup: string;
    input: readonly [string, string];
    format: readonly [string, string];
    declared: readonly [string, string];
    infer: readonly [string, string];
    parse: readonly [string, string];
    order: readonly [string, string];
    output: readonly [string, string];
  }>
> = {
  zh: {
    ruleGroup: '解析规则判定',
    input: ['字段声明 + 原始数据', '按 name 定位并校验组合'],
    format: ['有 format', '格式类型 · 格式解析器'],
    declared: ['有 type，无 format', '声明类型 · 默认转换'],
    infer: ['type、format 均省略', '样本推断 · 默认转换'],
    parse: ['解析字段值', '应用选定的解析规则'],
    order: ['检查分类顺序', '仅分类有效 · 缺省按出现序'],
    output: ['规范化结果', '字段模型 · 标准值'],
  },
  en: {
    ruleGroup: 'Rule selection',
    input: ['Field decl + raw rows', 'locate by name · validate'],
    format: ['With format', 'format type · format parser'],
    declared: ['type, no format', 'declared type · default coercion'],
    infer: ['Neither type nor format', 'inferred type · default coercion'],
    parse: ['Parse values', 'apply selected rule'],
    order: ['Category order', 'categorical only · appearance'],
    output: ['Canonical result', 'field model · values'],
  },
};
