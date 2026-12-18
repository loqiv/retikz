import type { IRPosition, PathCommand } from '@retikz/core';
import { commandArcPointAt, isPositionTuple, polar } from '@retikz/core';
import type { CurveSegment, CurveSegmentSample, Vector2 } from '@retikz/math';
import { curve, curveMetrics, vector2 } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';
import type { IRRibbonDirection } from '../schema';
import type { RibbonSegment } from './types';

/** 将二维方向向量归一化为单位向量，为零向量或含非有限数值时抛出 `GeometryInvalid` 错误 */
const normalizeVector = (vector: Vector2, source: string): Vector2 => {
  const normalized = vector2.normalizeOrNull(vector);
  if (normalized === null) {
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon ${source} direction must be a finite nonzero vector.`,
      details: { source, vector },
    });
  }

  return normalized;
};

/** 将角度（度）、二维向量或无原点极坐标解析为端面单位轴向量，零向量或非有限值时抛出 `GeometryInvalid` 错误 */
export const directionToSectionAxis = (direction: IRRibbonDirection, source: string): Vector2 => {
  if (typeof direction === 'number') {
    return vector2.fromAngleDegrees(direction);
  }

  if (isPositionTuple(direction)) {
    return normalizeVector(direction, source);
  }

  return normalizeVector(polar.toPosition(direction), source);
};

/** 将单条开放路径命令转换为保留圆弧方向与椭圆旋转角的数学曲线段。未以 `move` 开头、含多个 `move` 或含 `close` 时抛出 `GeometryInvalid` 错误 */
export const commandsToCurves = (commands: ReadonlyArray<PathCommand>, source = 'centerline'): Array<CurveSegment> => {
  const requireCursor = (cursor: IRPosition | undefined, command: PathCommand): IRPosition => {
    if (cursor !== undefined) return cursor;

    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon centerline command "${command.kind}" has no current point; start with a move step.`,
      details: { command: command.kind },
    });
  };

  const curves: Array<CurveSegment> = [];
  let cursor: IRPosition | undefined;
  let moveCount = 0;

  for (const command of commands) {
    switch (command.kind) {
      case 'move':
        moveCount += 1;
        if (moveCount > 1) {
          throw new RetikzExtensionError({
            code: RetikzExtensionErrorCode.GeometryInvalid,
            message: `Ribbon ${source} must be a single open subpath; multiple move commands are not supported.`,
            details: { moveCount, source },
          });
        }

        cursor = command.to;
        break;
      case 'line':
      case 'quad':
      case 'cubic': {
        const from = requireCursor(cursor, command);
        switch (command.kind) {
          case 'line':
            curves.push({ ...command, from });
            break;
          case 'quad':
            curves.push({ ...command, from, kind: 'quadraticBezier' });
            break;
          default:
            curves.push({ ...command, from, kind: 'cubicBezier' });
            break;
        }
        cursor = command.to;
        break;
      }
      case 'arc':
      case 'ellipseArc': {
        requireCursor(cursor, command);
        const angles = {
          startAngleDeg: command.startAngle,
          endAngleDeg: command.endAngle,
          counterClockwise: command.counterClockwise,
        };
        curves.push(
          command.kind === 'arc'
            ? { kind: 'arc', center: command.center, radius: command.radius, ...angles }
            : {
                kind: 'ellipseArc',
                center: command.center,
                radiusX: command.radiusX,
                radiusY: command.radiusY,
                rotationDeg: command.rotation,
                ...angles,
              },
        );
        cursor = commandArcPointAt(command, command.endAngle);
        break;
      }
      case 'close':
        throw new RetikzExtensionError({
          code: RetikzExtensionErrorCode.GeometryInvalid,
          message: `Ribbon ${source} must be open; close/cycle is not supported.`,
          details: { command: command.kind, source },
        });
    }
  }

  return curves;
};

/** 按距起点的累计弧长在中心线上采样位置与单位切向量，超出总弧长时落到末段终点 */
export const sampleAtDistance = (
  segments: ReadonlyArray<RibbonSegment>,
  totalLength: number,
  target: number,
): CurveSegmentSample => {
  let acc = 0;

  for (const segment of segments) {
    const end = acc + segment.length;
    if (target <= end || segment === segments[segments.length - 1]) {
      return segment.sampleAtDistance(target - acc);
    }

    acc = end;
  }

  return segments[segments.length - 1].sampleAt(1);
};

/** 把一条开放路径转换为可采样中心线时所需的命令及错误来源标识 */
type InputCommandSegments = {
  /** 用于提取中心线段的结构化路径命令 */
  commands: ReadonlyArray<PathCommand>;
  /** 错误诊断中标识中心线来源的名称 */
  source: string;
};

/** 校验边界路径为非零长度的单条开放子路径且不构建采样查找表，否则抛出 `GeometryInvalid` 错误 */
export const assertValidOpenBoundary = (commands: ReadonlyArray<PathCommand>, source: string): void => {
  let totalLength = 0;
  for (const geometry of commandsToCurves(commands, source)) {
    const length = curve.approximateLength(geometry);
    if (length > 0) totalLength += length;
  }
  if (!Number.isFinite(totalLength) || totalLength <= 0) {
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon ${source} has zero length; at least one nonzero segment is required.`,
      details: { source, totalLength },
    });
  }
};

/** 从单条开放路径命令构建过滤零长度段且含弧长索引的可采样中心线段与总弧长，结构非法或总弧长非正时抛出 `GeometryInvalid` 错误 */
export const segmentsFromCommands = ({
  commands,
  source,
}: InputCommandSegments): { segments: Array<RibbonSegment>; totalLength: number } => {
  const segments: Array<RibbonSegment> = [];
  let totalLength = 0;
  for (const geometry of commandsToCurves(commands, source)) {
    const metrics = curveMetrics.prepare(geometry);
    if (metrics === null || !(metrics.length > 0)) continue;
    const length = metrics.length;
    totalLength += length;
    segments.push({
      length,
      sampleAt: t => curve.sampleAt(geometry, t),
      sampleAtDistance: distance => curve.sampleAt(geometry, curveMetrics.parameterAt(metrics, distance)),
    });
  }
  if (!Number.isFinite(totalLength) || totalLength <= 0) {
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon ${source} has zero length; at least one nonzero segment is required.`,
      details: source === 'centerline' ? { totalLength } : { source, totalLength },
    });
  }

  return { segments, totalLength };
};
