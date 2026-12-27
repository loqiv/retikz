import type { IRPathLabel, IRTextBlock } from '@retikz/core';
import type { FC } from 'react';

import { KernelDisplayName } from '../../shared';

/** 以子内容声明路径段标签，支持全部 `IRPathLabel` 外观、偏移、倾斜与断线选项 */
export type StepLabelProps = Omit<IRPathLabel, 'text'> & {
  /** 标签正文（纯文本、富文本行或 TeX 公式块） */
  children: IRTextBlock;
};

/**
 * 路径段标签
 * @description 以 Step 子元素声明标签；显式 label 优先
 */
export const StepLabel: FC<StepLabelProps> = () => null;
StepLabel.displayName = KernelDisplayName.StepLabel;
