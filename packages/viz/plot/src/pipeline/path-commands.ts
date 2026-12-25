import type { IRStep, PathCommand } from '@retikz/core';
import type { Position } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFinitePoint, point } from '@retikz/math';

import type { ArcCommandGeometry } from '../geometry';
import { calculateArcCommandGeometry, isZeroSweepArc } from '../geometry';

export {
  assertRibbonCommandsCompatible,
  isSingleStraightLineCommands,
  materializeOpenPathCommands,
  reversePathCommands,
} from '../geometry';

/** `pathCommandsToSteps` 下沉选项 */
export type PathCommandsToStepsOptions = Readonly<{
  /** 是否允许规范顺时针整圈圆 / 轴对齐整椭圆折叠为 `circlePath` / `ellipsePath`；闭合区域拼合半边与 Ribbon 中心线传 `false` 以保留精确方向与 `close` 拓扑 */
  standaloneFullArc?: boolean;
}>;

const isCanonicalZeroAngle = (angle: number | undefined): boolean => {
  if (angle === undefined) return true;
  const normalized = ((angle % 360) + 360) % 360;
  return normalized <= DEFAULT_EPSILON || Math.abs(normalized - 360) <= DEFAULT_EPSILON;
};

const stripTrailingCycle = (steps: ReadonlyArray<IRStep>): ReadonlyArray<IRStep> =>
  steps.length > 0 && steps[steps.length - 1].kind === 'cycle' ? steps.slice(0, steps.length - 1) : steps;

/** 仅当整条命令序列为独立规范顺时针 `0° → 360°` 整圆或轴对齐整椭圆（无后续连接绘制命令，且不改写起点与扫向）时返回闭式 `circlePath`/`ellipsePath` 步骤 */
const tryStandaloneFullArcSteps = (commands: ReadonlyArray<PathCommand>): Array<IRStep> | undefined => {
  let startIndex = 0;
  let endIndex = commands.length - 1;
  let leadingMove: Extract<PathCommand, { kind: 'move' }> | undefined;

  const first = commands[startIndex];
  if (first.kind === 'move') {
    leadingMove = first;
    startIndex += 1;
  }
  if (commands[endIndex]?.kind === 'close') {
    endIndex -= 1;
  }
  if (startIndex !== endIndex) return undefined;

  const target = commands[startIndex];
  if (target.kind !== 'arc' && target.kind !== 'ellipseArc') return undefined;
  if (target.counterClockwise === true) return undefined;

  const arc = calculateArcCommandGeometry(target);
  if (arc === null) return undefined;

  const sweep = arc.endAngle - arc.startAngle;
  if (sweep < 360 - DEFAULT_EPSILON || sweep > 360 + DEFAULT_EPSILON) return undefined;
  if (!isCanonicalZeroAngle(arc.startAngle)) return undefined;
  if (!arc.isCircle && !isCanonicalZeroAngle(arc.rotation)) return undefined;

  if (leadingMove !== undefined) {
    if (!isFinitePoint(leadingMove.to)) return undefined;
    const atStart = point.distance(leadingMove.to, arc.start) <= DEFAULT_EPSILON;
    const atCenter = point.distance(leadingMove.to, arc.center) <= DEFAULT_EPSILON;
    if (!atStart && !atCenter) return undefined;
  }

  return [
    { type: 'step', kind: 'move', to: arc.center },
    arc.isCircle
      ? { type: 'step', kind: 'circlePath', radius: arc.radiusX }
      : { type: 'step', kind: 'ellipsePath', radius: { x: arc.radiusX, y: arc.radiusY } },
  ];
};

/** 将旋转椭圆弧按每段扫角 ≤ 90° 解析分解为三次贝塞尔步骤（归一化径向误差 `< 3e-4 × max(rx, ry)`） */
const emitRotatedEllipseArcSteps = (arc: ArcCommandGeometry, steps: Array<IRStep>): void => {
  const totalSweepDeg = arc.endAngle - arc.startAngle;
  const segmentCount = Math.max(1, Math.ceil(Math.abs(totalSweepDeg) / 90));
  const deltaRad = (totalSweepDeg / segmentCount) * DEG_TO_RAD;
  const alpha = (4 / 3) * Math.tan(deltaRad / 4);
  const startRad = arc.startAngle * DEG_TO_RAD;
  const rotRad = arc.rotation * DEG_TO_RAD;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const [cx, cy] = arc.center;
  const rx = arc.radiusX;
  const ry = arc.radiusY;

  const toWorld = (lx: number, ly: number): Position => [cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR];

  for (let index = 0; index < segmentCount; index += 1) {
    const t0 = startRad + deltaRad * index;
    const t1 = t0 + deltaRad;
    const c0 = Math.cos(t0);
    const s0 = Math.sin(t0);
    const c1 = Math.cos(t1);
    const s1 = Math.sin(t1);
    const q0x = rx * c0;
    const q0y = ry * s0;
    const q3x = rx * c1;
    const q3y = ry * s1;
    const q1x = q0x - alpha * rx * s0;
    const q1y = q0y + alpha * ry * c0;
    const q2x = q3x + alpha * rx * s1;
    const q2y = q3y - alpha * ry * c1;
    steps.push({
      type: 'step',
      kind: 'cubic',
      control1: toWorld(q1x, q1y),
      control2: toWorld(q2x, q2y),
      to: toWorld(q3x, q3y),
    });
  }
};

/** 将 Core `PathCommand` 序列统一转换为 Core `IRStep` 步骤序列；遇非法参数或无可绘命令时返回 `null` */
export const pathCommandsToSteps = (
  commands: ReadonlyArray<PathCommand>,
  options?: PathCommandsToStepsOptions,
): Array<IRStep> | null => {
  if (commands.length === 0) return null;

  if (options?.standaloneFullArc !== false) {
    const standalone = tryStandaloneFullArcSteps(commands);
    if (standalone !== undefined) return standalone;
  }

  const steps: Array<IRStep> = [];
  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let drawableCount = 0;

  for (const command of commands) {
    switch (command.kind) {
      case 'move': {
        if (!isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        steps.push({ type: 'step', kind: 'move', to });
        cursor = to;
        subpathStart = to;
        break;
      }
      case 'line': {
        if (cursor === null || !isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        steps.push({ type: 'step', kind: 'line', to });
        cursor = to;
        drawableCount += 1;
        break;
      }
      case 'quad': {
        if (cursor === null || !isFinitePoint(command.control) || !isFinitePoint(command.to)) return null;
        const to: Position = [command.to[0], command.to[1]];
        steps.push({
          type: 'step',
          kind: 'curve',
          control: [command.control[0], command.control[1]],
          to,
        });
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
        steps.push({
          type: 'step',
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
        const span = Math.abs(arc.endAngle - arc.startAngle);

        if (cursor === null) {
          steps.push({ type: 'step', kind: 'move', to: arc.start });
          subpathStart = arc.start;
        } else if (point.distance(cursor, arc.start) > DEFAULT_EPSILON) {
          steps.push({ type: 'step', kind: 'line', to: arc.start });
          drawableCount += 1;
        }

        if (arc.isCircle || isCanonicalZeroAngle(arc.rotation)) {
          const radius = arc.isCircle ? arc.radiusX : { x: arc.radiusX, y: arc.radiusY };
          if (span >= 360 - DEFAULT_EPSILON) {
            const midAngle = arc.startAngle + (arc.endAngle - arc.startAngle) / 2;
            steps.push(
              {
                type: 'step',
                kind: 'arc',
                center: arc.center,
                radius,
                startAngle: arc.startAngle,
                endAngle: midAngle,
              },
              {
                type: 'step',
                kind: 'arc',
                center: arc.center,
                radius,
                startAngle: midAngle,
                endAngle: arc.endAngle,
              },
            );
          } else {
            steps.push({
              type: 'step',
              kind: 'arc',
              center: arc.center,
              radius,
              startAngle: arc.startAngle,
              endAngle: arc.endAngle,
            });
          }
        } else {
          emitRotatedEllipseArcSteps(arc, steps);
        }

        cursor = arc.end;
        drawableCount += 1;
        break;
      }
      case 'close': {
        if (cursor === null || subpathStart === null) return null;
        steps.push({ type: 'step', kind: 'cycle' });
        cursor = subpathStart;
        break;
      }
    }
  }

  return drawableCount > 0 ? steps : null;
};

/** 将顶边与已按返程顺序排好的底边步骤序列合并为单条闭合区域路径（剥离各自末尾 `cycle`，经 `line` 衔接并以单一 `cycle` 闭合） */
export const appendReturnPathSteps = (
  topSteps: ReadonlyArray<IRStep>,
  bottomSteps: ReadonlyArray<IRStep>,
): Array<IRStep> | null => {
  const openTop = stripTrailingCycle(topSteps);
  const openBottom = stripTrailingCycle(bottomSteps);
  if (openTop.length < 2 || openBottom.length < 2) return null;
  const firstBottom = openBottom[0];
  if (firstBottom.kind !== 'move') return null;

  return [
    ...openTop,
    { type: 'step', kind: 'line', to: firstBottom.to },
    ...openBottom.slice(1),
    { type: 'step', kind: 'cycle' },
  ];
};
