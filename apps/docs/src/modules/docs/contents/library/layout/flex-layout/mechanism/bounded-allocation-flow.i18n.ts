import type { Lang } from '@/i18n';

/** 有界伸展与收缩循环流程图的双语文案 */
export const boundedAllocationFlowI18n = {
  zh: {
    free: ['计算余量', '扣除间距与基础尺寸'],
    share: ['按权重分配', 'grow 或 shrink × basis'],
    clamp: ['钳制并冻结', '命中 min / max 锁定'],
    finish: ['分配结束', '保留未吸收余量'],
    retry: '更新余量，仍有未冻结项',
    done: '收敛',
  },
  en: {
    free: ['Compute free space', 'Subtract gaps and bases'],
    share: ['Distribute', 'grow or shrink × basis'],
    clamp: ['Clamp and freeze', 'Lock at min / max'],
    finish: ['Finish allocation', 'Keep residual space'],
    retry: 'Update free space & retry',
    done: 'Converged',
  },
} satisfies Record<
  Lang,
  {
    free: readonly [string, string];
    share: readonly [string, string];
    clamp: readonly [string, string];
    finish: readonly [string, string];
    retry: string;
    done: string;
  }
>;
