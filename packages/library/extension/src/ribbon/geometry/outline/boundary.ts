import type { IRPosition, PathCommand } from '@retikz/core';

import { assertValidOpenBoundary } from '../centerline';
import { commandBoundsPoints, reverseCommands } from '../commands';

/** 校验上下开放边界后反转下边界并以直线首尾封口拼接闭合带状轮廓及包络点集。任一边界非有效非零开放路径或坐标非法时抛出 `GeometryInvalid` 错误 */
export const boundaryOutlineCommands = ({
  upper,
  lower,
}: {
  upper: ReadonlyArray<PathCommand>;
  lower: ReadonlyArray<PathCommand>;
}): { commands: Array<PathCommand>; points: Array<IRPosition> } => {
  assertValidOpenBoundary(upper, 'upper boundary');
  assertValidOpenBoundary(lower, 'lower boundary');
  const reversed = reverseCommands(lower);
  const first = reversed[0];
  const commands: Array<PathCommand> = [...upper];
  if (first.kind === 'move') commands.push({ kind: 'line', to: first.to });
  commands.push(...reversed.slice(1), { kind: 'close' });

  return { commands, points: commandBoundsPoints(commands) };
};
