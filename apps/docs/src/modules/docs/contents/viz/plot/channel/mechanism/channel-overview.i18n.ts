import type { Lang } from '@/i18n';

/** 通道数据流的双语标签 */
export const channelOverviewI18n: Record<Lang, Array<Array<string>>> = {
  zh: [
    ['绑定与数据', 'size ← amount'],
    ['解析纯映射', '字段范围 → 逐行取值'],
    ['图元下沉消费', 'MarkLowerDefinition → 节点布局'],
    ['描述映射', 'descriptor.legendForm 与域/值域'],
  ],
  en: [
    ['Binding and data', 'size ← amount'],
    ['Resolve pure mapping', 'Field extent → row values'],
    ['Mark lowering', 'MarkLowerDefinition → node layout'],
    ['Describe mapping', 'descriptor.legendForm & domain/range'],
  ],
};
