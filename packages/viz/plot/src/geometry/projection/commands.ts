import type { PathCommand } from '@retikz/core';
import type { Position } from '@retikz/math';
import { DEFAULT_EPSILON, isFinitePoint, point } from '@retikz/math';

import { RetikzPlotError } from '../../error';
import { calculateArcCommandGeometry, isZeroSweepArc } from './curve';

type DirectedOp =
  | { kind: 'line'; from: Position; to: Position }
  | { kind: 'quad'; from: Position; control: Position; to: Position }
  | { kind: 'cubic'; from: Position; control1: Position; control2: Position; to: Position }
  | { kind: 'arc'; command: Extract<PathCommand, { kind: 'arc' }> }
  | { kind: 'ellipseArc'; command: Extract<PathCommand, { kind: 'ellipseArc' }> };

const stripTrailingClose = (commands: ReadonlyArray<PathCommand>): ReadonlyArray<PathCommand> =>
  commands.length > 0 && commands[commands.length - 1].kind === 'close' ? commands.slice(0, -1) : commands;

/** 判断命令序列是否为单段开放直线 `[move, line]`，供同组网格合并优化复用 */
export const isSingleStraightLineCommands = (commands: ReadonlyArray<PathCommand>): boolean =>
  commands.length === 2 && commands[0].kind === 'move' && commands[1].kind === 'line';

/** 判断 `PathCommand` 序列是否合法且包含至少一条可绘制几何命令（与下沉期 `pathCommandsToSteps` 判定同源，避免仅含 `move` 或非法命令进入编译产物） */
export const hasDrawablePathCommands = (commands: ReadonlyArray<PathCommand>): boolean => {
  if (commands.length === 0) return false;

  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let drawableCount = 0;

  for (const command of commands) {
    switch (command.kind) {
      case 'move': {
        if (!isFinitePoint(command.to)) return false;
        cursor = [command.to[0], command.to[1]];
        subpathStart = cursor;
        break;
      }
      case 'line': {
        if (cursor === null || !isFinitePoint(command.to)) return false;
        cursor = [command.to[0], command.to[1]];
        drawableCount += 1;
        break;
      }
      case 'quad': {
        if (cursor === null || !isFinitePoint(command.control) || !isFinitePoint(command.to)) return false;
        cursor = [command.to[0], command.to[1]];
        drawableCount += 1;
        break;
      }
      case 'cubic': {
        if (
          cursor === null ||
          !isFinitePoint(command.control1) ||
          !isFinitePoint(command.control2) ||
          !isFinitePoint(command.to)
        ) {
          return false;
        }
        cursor = [command.to[0], command.to[1]];
        drawableCount += 1;
        break;
      }
      case 'arc':
      case 'ellipseArc': {
        const arc = calculateArcCommandGeometry(command);
        if (arc === null) return false;
        if (isZeroSweepArc(arc)) break;
        if (subpathStart === null) subpathStart = arc.start;
        cursor = arc.end;
        drawableCount += 1;
        break;
      }
      case 'close': {
        if (cursor === null || subpathStart === null) return false;
        cursor = subpathStart;
        break;
      }
    }
  }

  return drawableCount > 0;
};

/** 将单子路径 `PathCommand` 序列展开为显式开放路径：若末尾 `close` 隐含未闭合回连段，则物化为 `line(subpathStart)` 后再移除 `close` */
export const materializeOpenPathCommands = (commands: ReadonlyArray<PathCommand>): Array<PathCommand> | null => {
  if (commands.length === 0) return null;

  const out: Array<PathCommand> = [];
  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let subpathStarted = false;
  let drawableCount = 0;

  for (const command of commands) {
    switch (command.kind) {
      case 'move': {
        if (!isFinitePoint(command.to) || subpathStarted) return null;
        const to: Position = [command.to[0], command.to[1]];
        out.push({ kind: 'move', to });
        cursor = to;
        subpathStart = to;
        subpathStarted = true;
        break;
      }
      case 'line': {
        if (cursor === null || !isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        out.push({ kind: 'line', to });
        cursor = to;
        drawableCount += 1;
        break;
      }
      case 'quad': {
        if (cursor === null || !isFinitePoint(command.control) || !isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        out.push({ kind: 'quad', control: [command.control[0], command.control[1]], to });
        cursor = to;
        drawableCount += 1;
        break;
      }
      case 'cubic': {
        if (
          cursor === null ||
          !isFinitePoint(command.control1) ||
          !isFinitePoint(command.control2) ||
          !isFinitePoint(command.to)
        ) {
          return null;
        }
        const to: Position = [command.to[0], command.to[1]];
        out.push({
          kind: 'cubic',
          control1: [command.control1[0], command.control1[1]],
          control2: [command.control2[0], command.control2[1]],
          to,
        });
        cursor = to;
        drawableCount += 1;
        break;
      }
      case 'arc':
      case 'ellipseArc': {
        const arc = calculateArcCommandGeometry(command);
        if (arc === null) return null;
        if (isZeroSweepArc(arc)) break;
        if (subpathStart === null) subpathStart = arc.start;
        subpathStarted = true;
        out.push(command);
        cursor = arc.end;
        drawableCount += 1;
        break;
      }
      case 'close': {
        if (cursor === null || subpathStart === null) return null;
        if (point.distance(cursor, subpathStart) > DEFAULT_EPSILON) {
          out.push({ kind: 'line', to: subpathStart });
          cursor = subpathStart;
        }
        break;
      }
    }
  }

  return drawableCount > 0 ? out : null;
};

/** 反转单子路径 `PathCommand` 序列的绘制方向（供闭合面积图底边反向拼接，保证跨接缝方向与顶边严格相反） */
export const reversePathCommands = (commands: ReadonlyArray<PathCommand>): Array<PathCommand> | null => {
  if (commands.length === 0) return null;

  const ops: Array<DirectedOp> = [];
  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let subpathStarted = false;

  for (const command of commands) {
    switch (command.kind) {
      case 'move': {
        if (!isFinitePoint(command.to) || subpathStarted) return null;
        cursor = [command.to[0], command.to[1]];
        subpathStart = cursor;
        subpathStarted = true;
        break;
      }
      case 'line': {
        if (cursor === null || !isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        ops.push({ kind: 'line', from: cursor, to });
        cursor = to;
        break;
      }
      case 'quad': {
        if (cursor === null || !isFinitePoint(command.control) || !isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        ops.push({ kind: 'quad', from: cursor, control: [command.control[0], command.control[1]], to });
        cursor = to;
        break;
      }
      case 'cubic': {
        if (
          cursor === null ||
          !isFinitePoint(command.control1) ||
          !isFinitePoint(command.control2) ||
          !isFinitePoint(command.to)
        ) {
          return null;
        }
        const to: Position = [command.to[0], command.to[1]];
        ops.push({
          kind: 'cubic',
          from: cursor,
          control1: [command.control1[0], command.control1[1]],
          control2: [command.control2[0], command.control2[1]],
          to,
        });
        cursor = to;
        break;
      }
      case 'arc': {
        const arc = calculateArcCommandGeometry(command);
        if (arc === null) return null;
        if (isZeroSweepArc(arc)) break;
        if (cursor !== null && point.distance(cursor, arc.start) > DEFAULT_EPSILON) {
          ops.push({ kind: 'line', from: cursor, to: arc.start });
        }
        if (subpathStart === null) subpathStart = arc.start;
        subpathStarted = true;
        ops.push({
          kind: 'arc',
          command: {
            kind: 'arc',
            center: arc.center,
            radius: arc.radiusX,
            startAngle: arc.startAngle,
            endAngle: arc.endAngle,
            counterClockwise: arc.endAngle < arc.startAngle,
          },
        });
        cursor = arc.end;
        break;
      }
      case 'ellipseArc': {
        const arc = calculateArcCommandGeometry(command);
        if (arc === null) return null;
        if (isZeroSweepArc(arc)) break;
        if (cursor !== null && point.distance(cursor, arc.start) > DEFAULT_EPSILON) {
          ops.push({ kind: 'line', from: cursor, to: arc.start });
        }
        if (subpathStart === null) subpathStart = arc.start;
        subpathStarted = true;
        ops.push({
          kind: 'ellipseArc',
          command: {
            kind: 'ellipseArc',
            center: arc.center,
            radiusX: arc.radiusX,
            radiusY: arc.radiusY,
            ...(command.rotation !== undefined ? { rotation: command.rotation } : {}),
            startAngle: arc.startAngle,
            endAngle: arc.endAngle,
            counterClockwise: arc.endAngle < arc.startAngle,
          },
        });
        cursor = arc.end;
        break;
      }
      case 'close': {
        if (cursor !== null && subpathStart !== null && point.distance(cursor, subpathStart) > DEFAULT_EPSILON) {
          ops.push({ kind: 'line', from: cursor, to: subpathStart });
          cursor = subpathStart;
        }
        break;
      }
    }
  }

  if (ops.length === 0 || cursor === null) return null;
  const reversed: Array<PathCommand> = [{ kind: 'move', to: cursor }];

  for (let index = ops.length - 1; index >= 0; index -= 1) {
    const op = ops[index];
    switch (op.kind) {
      case 'line':
        reversed.push({ kind: 'line', to: op.from });
        break;
      case 'quad':
        reversed.push({ kind: 'quad', control: op.control, to: op.from });
        break;
      case 'cubic':
        reversed.push({ kind: 'cubic', control1: op.control2, control2: op.control1, to: op.from });
        break;
      case 'arc':
        reversed.push({
          kind: 'arc',
          center: op.command.center,
          radius: op.command.radius,
          startAngle: op.command.endAngle,
          endAngle: op.command.startAngle,
          counterClockwise: !(op.command.counterClockwise ?? false),
        });
        break;
      case 'ellipseArc':
        reversed.push({
          kind: 'ellipseArc',
          center: op.command.center,
          radiusX: op.command.radiusX,
          radiusY: op.command.radiusY,
          ...(op.command.rotation !== undefined ? { rotation: op.command.rotation } : {}),
          startAngle: op.command.endAngle,
          endAngle: op.command.startAngle,
          counterClockwise: !(op.command.counterClockwise ?? false),
        });
        break;
    }
  }

  return reversed;
};

/** 确定单子路径命令的起笔点（显式 `move` 或首个有效 `arc`/`ellipseArc` 起点） */
const commandStartPointOf = (
  commands: ReadonlyArray<PathCommand>,
): { start: Position; restStartIndex: number } | null => {
  if (commands.length === 0) return null;
  const first = commands[0];
  if (first.kind === 'move') {
    return isFinitePoint(first.to) ? { start: [first.to[0], first.to[1]], restStartIndex: 1 } : null;
  }
  if (first.kind === 'arc' || first.kind === 'ellipseArc') {
    const arc = calculateArcCommandGeometry(first);
    return arc === null ? null : { start: arc.start, restStartIndex: 0 };
  }
  return null;
};

/** 将顶边与已按返程顺序排好的底边 `PathCommand` 序列合并为单条闭合区域路径（剥离各自末尾 `close`，经 `line` 衔接并以单一 `close` 闭合） */
export const appendReturnPathCommands = (
  topCommands: ReadonlyArray<PathCommand>,
  bottomCommands: ReadonlyArray<PathCommand>,
): Array<PathCommand> | null => {
  const openTop = stripTrailingClose(topCommands);
  const openBottom = stripTrailingClose(bottomCommands);
  if (openTop.length === 0 || openBottom.length === 0) return null;
  const bottomStart = commandStartPointOf(openBottom);
  if (bottomStart === null) return null;

  return [
    ...openTop,
    { kind: 'line', to: bottomStart.start },
    ...openBottom.slice(bottomStart.restStartIndex),
    { kind: 'close' },
  ];
};

/** 在下沉优化前校验 `ribbon` 链接源命令为单一连续可绘开放子路径（禁止空序列、仅 `move`、多子路径或 `close` 闭合） */
export const assertRibbonCommandsCompatible = (commands: ReadonlyArray<PathCommand>): void => {
  let subpathStarted = false;
  for (const command of commands) {
    if (command.kind === 'close') {
      throw new RetikzPlotError(
        'plot: ribbon link requires a single continuous open centerline without multiple subpaths or close commands',
      );
    }
    if (command.kind === 'move') {
      if (subpathStarted) {
        throw new RetikzPlotError(
          'plot: ribbon link requires a single continuous open centerline without multiple subpaths or close commands',
        );
      }
      subpathStarted = true;
    } else if (command.kind === 'arc' || command.kind === 'ellipseArc') {
      const arc = calculateArcCommandGeometry(command);
      if (arc !== null && !isZeroSweepArc(arc)) subpathStarted = true;
    }
  }
  if (!hasDrawablePathCommands(commands)) {
    throw new RetikzPlotError(
      'plot: ribbon link requires a single continuous open centerline with at least one drawable segment',
    );
  }
};
