import type { ArcPathCommand, EllipseArcPathCommand, PathCommand } from '@retikz/core';
import { commandArcStart, commandArcSweep, commandEndpoint, commandArcPointAt } from '@retikz/core';
import type { Position } from '@retikz/math';
import { DEFAULT_EPSILON } from '@retikz/math';

import { defaultRound } from './utils';

type ArcCommand = ArcPathCommand | EllipseArcPathCommand;

/**
 * SVG `<path>` A 命令的 large-arc-flag 与 sweep-flag
 * @description largeArc：对齐后的弧跨度 |Δ| > 180° 为 1；sweep：屏幕坐标顺时针为 1、逆时针为 0
 */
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

/**
 * 把单个 ellipseArc 命令编码为 SVG d 片段（按需拆 360° 退化）
 * @description SVG A 命令在弧跨度 = 360° 时退化为零长（起点==终点 → 不画）；拆成两段半弧绕过。其他跨度直接一段。返回的字符串数组按序拼到 d
 */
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

const isPointEqual = (a: Position, b: Position): boolean =>
  Math.abs(a[0] - b[0]) <= DEFAULT_EPSILON && Math.abs(a[1] - b[1]) <= DEFAULT_EPSILON;

/**
 * 将结构化路径命令序列转换为 SVG `<path>` 的 `d` 属性字符串
 * @description 360° 整圆/整椭圆弧会自动拆分为两段半弧，避免 SVG `A` 命令因起终点重合而退化
 * @param commands 结构化路径命令数组
 * @param round 可选的坐标取整函数，默认保留 2 位小数
 * @returns SVG `d` 属性字符串；命令为空时返回空字符串
 */
export const buildPathD = (
  commands: ReadonlyArray<PathCommand>,
  round: (n: number) => number = defaultRound,
): string => {
  if (commands.length === 0) return '';

  const tokens: Array<string> = [];
  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let activeSubpath = false;

  for (const command of commands) {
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
        } else if (!isPointEqual(cursor, startPoint)) {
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
