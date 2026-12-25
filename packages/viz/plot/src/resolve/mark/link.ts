import { getPathStepSlots } from '@retikz/core';

import type { IRPlotLinkMark, IRPlotMarkTarget } from '../../schemas';

/** 遍历连接图元声明中所有图元锚点引用（`from`/`to` 或 `steps` 槽位） */
export const forEachLinkMarkTarget = (
  mark: IRPlotLinkMark,
  visit: (role: string, target: IRPlotMarkTarget) => void,
): void => {
  if ('steps' in mark.encodings) {
    for (let index = 0; index < mark.encodings.steps.length; index += 1) {
      for (const { slot, value } of getPathStepSlots(mark.encodings.steps[index])) {
        if ('mark' in value) visit(`steps.${index}.${slot}`, value);
      }
    }
    return;
  }
  if ('mark' in mark.encodings.from) visit('from', mark.encodings.from);
  if ('mark' in mark.encodings.to) visit('to', mark.encodings.to);
};
