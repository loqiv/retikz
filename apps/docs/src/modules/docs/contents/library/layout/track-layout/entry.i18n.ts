import type { Lang } from '@/i18n';

/** TrackLayout 入口示例文案 */
export const entryI18n: Record<
  Lang,
  {
    hostLabel: string;
    hostValue: string;
    timeoutLabel: string;
    timeoutValue: string;
    regionLabel: string;
    regionValue: string;
  }
> = {
  zh: {
    hostLabel: '主机地址',
    hostValue: 'api.retikz.dev',
    timeoutLabel: '最大连接超时时间',
    timeoutValue: '3000 ms',
    regionLabel: '区域',
    regionValue: 'ap-east-1',
  },
  en: {
    hostLabel: 'Host',
    hostValue: 'api.retikz.dev',
    timeoutLabel: 'Connection timeout',
    timeoutValue: '3000 ms',
    regionLabel: 'Region',
    regionValue: 'ap-east-1',
  },
};
