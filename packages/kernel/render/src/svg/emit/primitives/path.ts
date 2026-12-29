import type { ArcPathCommand, EllipseArcPathCommand, PathCommand } from '@retikz/core';
import { commandArcPointAt, commandArcStart, commandArcSweep, commandEndpoint } from '@retikz/core';
import type { Position } from '@retikz/math';
import { DEFAULT_EPSILON } from '@retikz/math';

import { roundSvgCoordinate } from '../_shared';

type ArcCommand = ArcPathCommand | EllipseArcPathCommand;

/** 计算 SVG `<path>` `A` 命令的 `largeArc`（弧跨度绝对值 > 180° 时为 1）与 `sweep`（屏幕坐标顺时针为 1，逆时针为 0）标志 */
const arcSvgFlags = (
  startAngleDeg: number,
  endAngleDeg: number,
  direction: 1 | -1,
): { largeArc: 0 | 1; sweep: 0 | 1 } => {
  const delta = Math.abs(endAngleDeg - startAngleDeg);
  return {
    largeArc: delta > 180 ? 1 : 0,
    sweep: direction === 1 ? 1 : 0,
  };
};

/** 将单个 `arc` / `ellipseArc` 命令编码为 SVG `d` 片段数组；跨度达 360° 时拆成两段半弧以避免起终点重合退化 */
const ellipseArcTokens = (command: ArcCommand, round: (n: number) => number): Array<string> => {
  const { start: startAngle, end: endAngle, direction } = commandArcSweep(command);
  const rx = command.kind === 'arc' ? command.radius : command.radiusX;
  const ry = command.kind === 'arc' ? command.radius : command.radiusY;
  const rotation = command.kind === 'arc' ? 0 : (command.rotation ?? 0);
  const span = Math.abs(endAngle - startAngle);
  if (span >= 360 - DEFAULT_EPSILON) {
    // 拆两段半弧避 360° 退化
    const mid = startAngle + (endAngle - startAngle) / 2;
    const midPoint = commandArcPointAt(command, mid);
    const endPoint = commandArcPointAt(command, endAngle);
    const flags1 = arcSvgFlags(startAngle, mid, direction);
    const flags2 = arcSvgFlags(mid, endAngle, direction);

    return [
      `A ${round(rx)} ${round(ry)} ${round(rotation)} ${flags1.largeArc} ${flags1.sweep} ${round(midPoint[0])} ${round(midPoint[1])}`,
      `A ${round(rx)} ${round(ry)} ${round(rotation)} ${flags2.largeArc} ${flags2.sweep} ${round(endPoint[0])} ${round(endPoint[1])}`,
    ];
  }

  const endPoint = commandArcPointAt(command, endAngle);
  const flags = arcSvgFlags(startAngle, endAngle, direction);

  return [
    `A ${round(rx)} ${round(ry)} ${round(rotation)} ${flags.largeArc} ${flags.sweep} ${round(endPoint[0])} ${round(endPoint[1])}`,
  ];
};

/** 将结构化路径命令序列转换为 SVG `<path>` 的 `d` 属性字符串；360° 整弧会自动拆成两段半弧以避免起终点重合退化 */
export const buildPathD = (
  commands: ReadonlyArray<PathCommand>,
  round: (n: number) => number = roundSvgCoordinate,
): string => {
  const count = commands.length;
  if (count === 0) return '';

  // ⚡最常见的 2 指令直线路径（move + line）直接拼串返回，跳过 tokens 数组分配
  if (count === 2) {
    const first = commands[0];
    const second = commands[1];
    if (first.kind === 'move' && second.kind === 'line') {
      return `M ${round(first.to[0])} ${round(first.to[1])} L ${round(second.to[0])} ${round(second.to[1])}`;
    }
  }

  const tokens: Array<string> = [];
  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let activeSubpath = false;

  for (let index = 0; index < count; index++) {
    const command = commands[index];
    switch (command.kind) {
      case 'move':
        tokens.push(`M ${round(command.to[0])} ${round(command.to[1])}`);
        cursor = command.to;
        subpathStart = command.to;
        activeSubpath = true;
        break;
      case 'line':
        tokens.push(`L ${round(command.to[0])} ${round(command.to[1])}`);
        cursor = command.to;
        activeSubpath = true;
        break;
      case 'quad':
        tokens.push(
          `Q ${round(command.control[0])} ${round(command.control[1])} ${round(command.to[0])} ${round(command.to[1])}`,
        );
        cursor = command.to;
        activeSubpath = true;
        break;
      case 'cubic':
        tokens.push(
          `C ${round(command.control1[0])} ${round(command.control1[1])} ${round(command.control2[0])} ${round(command.control2[1])} ${round(command.to[0])} ${round(command.to[1])}`,
        );
        cursor = command.to;
        activeSubpath = true;
        break;
      case 'close':
        tokens.push('Z');
        cursor = subpathStart;
        activeSubpath = false;
        break;
      case 'arc':
      case 'ellipseArc': {
        const startPoint = commandArcStart(command);
        if (!activeSubpath || cursor === null) {
          tokens.push(`M ${round(startPoint[0])} ${round(startPoint[1])}`);
          subpathStart = startPoint;
        } else if (!(
          Math.abs(cursor[0] - startPoint[0]) <= DEFAULT_EPSILON &&
          Math.abs(cursor[1] - startPoint[1]) <= DEFAULT_EPSILON
        )) {
          tokens.push(`L ${round(startPoint[0])} ${round(startPoint[1])}`);
        }

        const arcTokens = ellipseArcTokens(command, round);

        for (const t of arcTokens) tokens.push(t);
        cursor = commandEndpoint(command);
        activeSubpath = true;
        break;
      }
      default: {
        // exhaustive 防御：新增 kind 必须在此扩展
        const exhaustive: never = command;
        return exhaustive;
      }
    }
  }

  return tokens.join(' ');
};
