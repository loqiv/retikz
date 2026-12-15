import type { IRPosition, PathCommand } from '@retikz/core';
import { commandArcPointAt, isPositionTuple, polar } from '@retikz/core';
import type { CurveSegment, CurveSegmentSample, Vector2 } from '@retikz/math';
import { curve, curveMetrics, vector2 } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';
import type { IRRibbonDirection } from '../schema';
import type { RibbonSegment } from './types';

/**
 * 将方向向量归一化为单位向量
 * @param vector 待归一化的二维方向向量
 * @param source 方向来源描述，用于在报错信息中指明端点或配置位置
 * @returns 归一化后的单位方向向量
 * @throws 当向量为零向量或包含非有限数值时抛出 `RetikzExtensionError`
 */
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

/**
 * 将端点方向声明解析为端面的单位轴向量
 * @description 支持角度值（单位为度）、二维方向向量以及不依赖命名原点的极坐标位置
 * @param direction 端点的显式横截面方向声明
 * @param source 方向来源标识（如 `'start'` 或 `'end'`），用于错误提示
 * @returns 归一化后的端面单位轴向量
 * @throws 当方向为零向量、包含非有限数值，或极坐标使用了字符串原点时抛出 `RetikzExtensionError`
 */
export const directionToSectionAxis = (direction: IRRibbonDirection, source: string): Vector2 => {
  if (typeof direction === 'number') {
    return vector2.fromAngleDegrees(direction);
  }

  if (isPositionTuple(direction)) {
    return normalizeVector(direction, source);
  }

  let vector: Vector2;
  try {
    vector = polar.toPosition(direction);
  } catch (cause) {
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon ${source} direction PolarPosition cannot use a string origin; use an angle or explicit vector instead.`,
      details: { source },
      cause,
    });
  }
  return normalizeVector(vector, source);
};

/**
 * 将单条开放路径转换为中心线采样与端帽投影共用的数学曲线段
 * @description 仅接受单条开放子路径，保留圆弧扫描方向与椭圆旋转角
 * @param commands 由核心路径物化服务生成的结构化路径命令序列
 * @param source 路径来源标识，用于错误提示，默认 `'centerline'`
 * @returns 按原路径顺序排列的曲线段
 * @throws 当路径未以 `move` 开头、包含多个 `move` 子路径或出现 `close` 闭合命令时抛出 `RetikzExtensionError`
 */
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

/**
 * 按距起点的累计弧长在整条中心线上采样位置与单位切向量
 * @description 会定位目标弧长所在的中心线段，并换算为该线段内的局部弧长进行采样；超出总弧长时落到末段终点
 * @param segments 按路径顺序排列的非空中心线段列表
 * @param totalLength 整条中心线的总弧长
 * @param target 距中心线起点的目标累计弧长
 * @returns 目标弧长处的采样点坐标与单位切向量
 */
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

/**
 * 校验边界路径为非零长度的单条开放子路径，不构建采样闭包与弧长查找表
 * @param commands 结构化路径命令序列
 * @param source 错误诊断中标识边界来源的名称
 * @throws 当路径不满足单条开放子路径要求，或总弧长非正、非有限时抛出 `RetikzExtensionError`
 */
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

/**
 * 从开放路径命令序列构建可采样的带状路径中心线段及总弧长
 * @description 依次校验开放路径结构、过滤零长度段并预构建弧长参数索引表
 * @param input 包含路径命令列表 `commands` 与错误来源标识 `source` 的输入对象
 * @returns 包含各中心线段 `segments` 与总弧长 `totalLength` 的结果对象
 * @throws 当路径不满足单条开放子路径要求，或总弧长非正、非有限时抛出 `RetikzExtensionError`
 */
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
