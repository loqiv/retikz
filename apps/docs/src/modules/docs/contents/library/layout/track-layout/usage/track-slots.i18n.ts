import type { Lang } from '@/i18n';

/** TrackLayout 多槽轨道与空槽示例文案 */
export const trackSlotsI18n: Record<
  Lang,
  {
    name: string;
    typeA: string;
    descA: string;
    nameB: string;
    descB: string;
    nameC: string;
    typeC: string;
    descC: string;
  }
> = {
  zh: {
    name: 'timeout',
    typeA: 'number',
    descA: '请求超时毫秒数',
    nameB: 'retryOnFailure',
    descB: '失败时自动重试（跳过中间槽）',
    nameC: 'endpoint',
    typeC: 'string',
    descC: '目标服务地址',
  },
  en: {
    name: 'timeout',
    typeA: 'number',
    descA: 'Request timeout in ms',
    nameB: 'retryOnFailure',
    descB: 'Retry automatically (empty middle slot)',
    nameC: 'endpoint',
    typeC: 'string',
    descC: 'Target service URL',
  },
};
