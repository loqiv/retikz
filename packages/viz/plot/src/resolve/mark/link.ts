import { getPathStepSlots } from '@retikz/core';

import type { IRPlotLinkMark, IRPlotMarkTarget } from '../../schemas';

/** 遍历连接图元显式 `steps` 内的全部目标/控制/轴向槽位 */
export const forEachLinkStepSlot = (mark: IRPlotLinkMark, visit: (path: string, value: unknown) => void): void => {
  if (!('steps' in mark.encodings)) return;
  for (let index = 0; index < mark.encodings.steps.length; index += 1) {
    for (const { slot, value } of getPathStepSlots(mark.encodings.steps[index])) {
      visit(`steps.${index}.${slot}`, value);
    }
  }
};

/** 遍历连接图元声明中所有图元锚点引用（`from`/`to` 或 `steps` 槽位） */
export const forEachLinkMarkTarget = (
  mark: IRPlotLinkMark,
  visit: (role: string, target: IRPlotMarkTarget) => void,
): void => {
  if ('steps' in mark.encodings) {
    forEachLinkStepSlot(mark, (path, value) => {
      if (value !== null && typeof value === 'object' && 'mark' in value) {
        visit(path, value as IRPlotMarkTarget);
      }
    });
    return;
  }
  if ('mark' in mark.encodings.from) visit('from', mark.encodings.from);
  if ('mark' in mark.encodings.to) visit('to', mark.encodings.to);
};
