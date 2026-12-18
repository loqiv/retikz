import { commandEndpoint, calculatePathBounds } from '@retikz/core';
import type { IRPosition, PathCommand } from '@retikz/core';
import { isFinitePoint } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';

/** 提取路径命令的控制包络点集（含贝塞尔控制点及圆弧/椭圆弧外接框角点）。存在非有限角度、非正半径或非有限坐标时抛出 `GeometryInvalid` 错误 */
export const commandBoundsPoints = (commands: ReadonlyArray<PathCommand>): Array<IRPosition> => {
  const points: Array<IRPosition> = [];

  for (const command of commands) {
    if ('to' in command) points.push(command.to);
    if (command.kind === 'quad') points.push(command.control);
    if (command.kind === 'cubic') points.push(command.control1, command.control2);
    if (command.kind === 'arc' || command.kind === 'ellipseArc') {
      const x = command.kind === 'arc' ? command.radius : command.radiusX;
      const y = command.kind === 'arc' ? command.radius : command.radiusY;
      if (!Number.isFinite(command.startAngle) || !Number.isFinite(command.endAngle) || x <= 0 || y <= 0)
        throw new RetikzExtensionError({
          code: RetikzExtensionErrorCode.GeometryInvalid,
          message: 'Ribbon arc geometry is invalid.',
          details: {},
        });

      if (command.kind === 'ellipseArc' && command.rotation) {
        const bounds = calculatePathBounds([command]);
        if (bounds) points.push([bounds.x, bounds.y], [bounds.x + bounds.width, bounds.y + bounds.height]);
        continue;
      }
      points.push([command.center[0] - x, command.center[1] - y], [command.center[0] + x, command.center[1] + y]);
    }
  }

  if (points.some(point => !isFinitePoint(point)))
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: 'Ribbon geometry contains non-finite coordinates.',
      details: {},
    });

  return points;
};

/** 按几何方向完全反转单条开放路径命令链，保持曲线阶数与形状不变。输入为空返回空数组，未以 `move` 开头或含 `close` 时抛出 `GeometryInvalid` 错误 */
export const reverseCommands = (commands: ReadonlyArray<PathCommand>): Array<PathCommand> => {
  let cursor: IRPosition | undefined;
  const reversed: Array<PathCommand> = [];

  for (const command of commands) {
    if (command.kind === 'move') {
      cursor = command.to;
      continue;
    }

    if (cursor === undefined || command.kind === 'close')
      throw new RetikzExtensionError({
        code: RetikzExtensionErrorCode.GeometryInvalid,
        message: 'Ribbon requires a single open path.',
        details: {},
      });

    switch (command.kind) {
      case 'line':
        reversed.push({ kind: 'line', to: cursor });
        break;
      case 'quad':
        reversed.push({ ...command, to: cursor });
        break;
      case 'cubic':
        reversed.push({ kind: 'cubic', control1: command.control2, control2: command.control1, to: cursor });
        break;
      default:
        reversed.push({ ...command, startAngle: command.endAngle, endAngle: command.startAngle });
        break;
    }

    cursor = commandEndpoint(command) ?? undefined;
  }

  return cursor === undefined ? [] : [{ kind: 'move', to: cursor }, ...reversed.reverse()];
};
