import type { CurveSegment, CurveSegmentSample, CurveLengthModel } from '@retikz/math';
import { clamp, curve, curveMetrics } from '@retikz/math';

import type { PathCommand } from '../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../error';
import type { IRPosition } from '../../../schemas';
import { toPathCurveSegment } from '../../_shared';
import { applyRoundedCorners } from './rounded-corners';
import type { PathCornerSpan } from './rounded-corners';

/** 基础路径降级结果，只保存几何命令、参数模型与边界点 */
export type LoweredPathGeometry = {
  /** 应用圆角后的有效路径命令 */
  commands: Array<PathCommand>;
  /** 圆角前的原始路径命令；无圆角改写时与 commands 共享引用 */
  originalCommands: Array<PathCommand>;
  /** 圆角前每条命令对应的源步骤下标 */
  originalStepIndexes: Array<number>;
  /** 原始命令到圆角后命令区间的映射 */
  spans: Array<Array<PathCornerSpan>>;
  /** 当前每条命令对应的源步骤下标 */
  stepIndexes: Array<number>;
  /** 路径几何边界点 */
  boundsPoints: Array<IRPosition>;
  /** 首末端点是否来自自动连接面求交 */
  endpointSource: {
    firstAutoBoundary: boolean;
    lastAutoBoundary: boolean;
  };
  /** 本次降级是否实际改写了圆角命令 */
  hasRoundedCommands: boolean;
};

/** 已定位的断线标签及实际视觉边界 */
export type PathInterruptionLabel = {
  /** 标签在路径上的逻辑位置 */
  sample: PathLabelSample;
  /** 绘制位置在视觉空间的边界点 */
  visualBoundsPoints: ReadonlyArray<IRPosition>;
  /** 每侧额外留白 */
  gap: number;
};

const DISTANCE_EPSILON = 1e-7;

/** 逻辑路径中单条绘制命令的几何与累计距离 */
export type PathCommandOccurrence = {
  /** 原始 Scene 命令 */
  command: PathCommand;
  /** 命令在编译后数组中的下标 */
  commandIndex: number;
  /** 可复用的未舍入曲线度量 */
  metrics: CurveLengthModel;
  /** 生成命令的源步骤下标 */
  sourceStepIndex: number;
  /** 所属连续子路径的下标 */
  subPathIndex: number;
  /** 命令的起点 */
  from: IRPosition;
  /** 命令的终点，close 指向所属子路径的起点 */
  to: IRPosition;
  /** 命令的全局逻辑距离起点 */
  logicalStart: number;
  /** 命令的全局逻辑距离终点 */
  logicalEnd: number;
  /** 所属子路径的逻辑距离起点 */
  subPathLogicalStart: number;
  /** 所属子路径的逻辑距离终点 */
  subPathLogicalEnd: number;
};

/** 连续子路径在整条路径上的距离范围 */
type SubPathGeometry = {
  /** 全局逻辑距离起点 */
  logicalStart: number;
  /** 全局逻辑距离终点 */
  logicalEnd: number;
};

/** 断线与标签采样共用的逻辑路径度量 */
export type PathMetrics = {
  /** 按绘制顺序排列的命令及其度量 */
  occurrences: Array<PathCommandOccurrence>;
  /** 全部绘制命令的累计长度 */
  totalLength: number;
};

/** 标签在逻辑路径上的已物化采样结果 */
export type PathLabelSample = {
  /** 几何采样点与切线 */
  sample: CurveSegmentSample;
  /** 采样点在整条逻辑路径上的距离 */
  logicalDistance: number;
  /** 采样命中的绘制命令及其度量 */
  occurrence: PathCommandOccurrence;
};

type PathCommandGeometry = Pick<PathCommandOccurrence, 'command' | 'from' | 'to'>;

const clampUnit = (value: number): number => clamp(value, 0, 1);

/** 按路径输出精度对两个坐标分量分别舍入 */
export const roundPoint = (point: IRPosition, round: (value: number) => number): IRPosition => [
  round(point[0]),
  round(point[1]),
];

/** 将绘制命令转换为数学曲线段 */
export const curveSegmentOfCommand = ({ command, from, to }: PathCommandGeometry): CurveSegment => {
  if (command.kind === 'line' || command.kind === 'close') {
    return { kind: 'line', from, to };
  }

  if (command.kind !== 'move') return toPathCurveSegment(command, from);

  throw new RetikzCoreError(RetikzCoreErrorCode.Compile, 'Cannot map a non-drawable path command to a curve.');
};

/** 按曲线段的局部参数采样位置与切线，贝塞尔零速奇点回退高阶导数方向 */
export const sampleCurveSegment = (segment: CurveSegment, parameter: number): CurveSegmentSample => {
  const t = clampUnit(parameter);
  const sample = curve.sampleAt(segment, t);
  if (segment.kind !== 'quadraticBezier' && segment.kind !== 'cubicBezier') return sample;
  // ⚡curve.sampleAt 仅在导数退化时回退为 [1, 0]，其余非水平切线无需重复求导
  if (sample.tangent[0] !== 1 || sample.tangent[1] !== 0) return sample;

  const inverse = 1 - t;
  const derivative = (axis: 0 | 1): number =>
    segment.kind === 'quadraticBezier'
      ? 2 * (inverse * (segment.control[axis] - segment.from[axis]) + t * (segment.to[axis] - segment.control[axis]))
      : 3 *
        (inverse * inverse * (segment.control1[axis] - segment.from[axis]) +
          2 * inverse * t * (segment.control2[axis] - segment.control1[axis]) +
          t * t * (segment.to[axis] - segment.control2[axis]));

  const derivativeX = derivative(0);
  const derivativeY = derivative(1);
  const speed = Math.hypot(derivativeX, derivativeY);
  if (speed > 1e-12) return { point: sample.point, tangent: [derivativeX / speed, derivativeY / speed] };

  const second = (axis: 0 | 1): number =>
    segment.kind === 'quadraticBezier'
      ? 2 * (segment.to[axis] - 2 * segment.control[axis] + segment.from[axis])
      : 6 *
        (inverse * (segment.control2[axis] - 2 * segment.control1[axis] + segment.from[axis]) +
          t * (segment.to[axis] - 2 * segment.control2[axis] + segment.control1[axis]));

  const side = t === 1 ? -1 : 1;
  let dx = side * second(0);
  let dy = side * second(1);
  if (Math.hypot(dx, dy) <= 1e-12 && segment.kind === 'cubicBezier') {
    dx = segment.to[0] - 3 * segment.control2[0] + 3 * segment.control1[0] - segment.from[0];
    dy = segment.to[1] - 3 * segment.control2[1] + 3 * segment.control1[1] - segment.from[1];
  }

  const magnitude = Math.hypot(dx, dy);
  return magnitude === 0 ? sample : { point: sample.point, tangent: [dx / magnitude, dy / magnitude] };
};

/** 按绘制命令的局部参数采样位置与切线 */
export const samplePathOccurrence = (occurrence: PathCommandOccurrence, parameter: number): CurveSegmentSample =>
  sampleCurveSegment(occurrence.metrics.segment, parameter);

/** 根据最终命令及其源步骤下标建立路径度量 */
export const buildPathMetrics = (
  commands: ReadonlyArray<PathCommand>,
  sourceStepIndexes: ReadonlyArray<number>,
): PathMetrics => {
  const occurrences: Array<PathCommandOccurrence> = [];
  const subPaths: Array<SubPathGeometry> = [];
  let cursor: IRPosition | undefined;
  let subPathStart: IRPosition | undefined;
  let subPathIndex = -1;
  let logicalDistance = 0;

  for (let commandIndex = 0; commandIndex < commands.length; commandIndex += 1) {
    const command = commands[commandIndex];
    if (command.kind === 'move') {
      cursor = command.to;
      subPathStart = cursor;
      subPathIndex += 1;
      subPaths.push({ logicalStart: logicalDistance, logicalEnd: logicalDistance });
      continue;
    }

    if (cursor === undefined || subPathStart === undefined || subPathIndex < 0) continue;

    let from = cursor;
    let to: IRPosition;
    switch (command.kind) {
      case 'line':
      case 'quad':
      case 'cubic': {
        to = command.to;
        break;
      }
      case 'arc':
      case 'ellipseArc': {
        const arcSegment = curveSegmentOfCommand({ command, from: cursor, to: cursor });
        from = curve.sampleAt(arcSegment, 0).point;
        to = curve.sampleAt(arcSegment, 1).point;
        break;
      }
      case 'close': {
        to = subPathStart;
        break;
      }
    }

    const rawOccurrence = {
      command,
      commandIndex,
      sourceStepIndex: sourceStepIndexes[commandIndex] ?? -1,
      subPathIndex,
      from,
      to,
      subPathLogicalStart: subPaths[subPathIndex].logicalStart,
      subPathLogicalEnd: 0,
    };
    const metrics = curveMetrics.prepare(curveSegmentOfCommand(rawOccurrence));
    if (metrics === null)
      throw new RetikzCoreError(RetikzCoreErrorCode.Compile, 'Path curve measurement did not converge.');
    const length = metrics.length;
    if (!Number.isFinite(logicalDistance + length))
      throw new RetikzCoreError(RetikzCoreErrorCode.Compile, 'Path cumulative length is not finite.');
    const occurrence: PathCommandOccurrence = {
      ...rawOccurrence,
      metrics,
      logicalStart: logicalDistance,
      logicalEnd: logicalDistance + length,
    };
    occurrences.push(occurrence);
    logicalDistance = occurrence.logicalEnd;
    cursor = to;
    subPaths[subPathIndex].logicalEnd = logicalDistance;
  }

  for (const occurrence of occurrences) {
    occurrence.subPathLogicalEnd = subPaths[occurrence.subPathIndex]?.logicalEnd ?? occurrence.logicalEnd;
  }

  return { occurrences, totalLength: logicalDistance };
};

/** 沿断线前的整条逻辑路径采样宿主标签 */
const samplePathMetrics = (geometry: PathMetrics, position: number): PathLabelSample | undefined => {
  const { occurrences, totalLength } = geometry;
  if (occurrences.length === 0 || !Number.isFinite(totalLength) || totalLength <= DISTANCE_EPSILON) return undefined;

  const lastDrawableIndex = occurrences.findLastIndex(
    occurrence => occurrence.logicalEnd - occurrence.logicalStart > DISTANCE_EPSILON,
  );
  const target = clampUnit(position) * totalLength;
  let consumed = 0;

  for (let index = 0; index < occurrences.length; index += 1) {
    const occurrence = occurrences[index];
    const length = occurrence.logicalEnd - occurrence.logicalStart;
    if (length <= DISTANCE_EPSILON) continue;
    if (target < consumed + length - DISTANCE_EPSILON || index === lastDrawableIndex) {
      const localDistance = Math.max(0, Math.min(length, target - consumed));
      const parameter = curveMetrics.parameterAt(occurrence.metrics, localDistance);

      return {
        sample: samplePathOccurrence(occurrence, parameter),
        logicalDistance: occurrence.logicalStart + localDistance,
        occurrence,
      };
    }

    consumed += length;
  }

  return undefined;
};

/** 保留原曲线形状，输出给定曲线段在参数区间的命令 */
export const sliceCurveSegmentCommand = (
  sourceSegment: CurveSegment,
  fromParameter: number,
  toParameter: number,
  round: (value: number) => number,
): PathCommand => {
  const start = clampUnit(fromParameter);
  const end = clampUnit(toParameter);
  const segment = curve.slice(sourceSegment, start, end);

  switch (segment.kind) {
    case 'line': {
      return { kind: 'line', to: roundPoint(segment.to, round) };
    }
    case 'quadraticBezier': {
      return {
        kind: 'quad',
        control: roundPoint(segment.control, round),
        to: roundPoint(segment.to, round),
      };
    }
    case 'cubicBezier': {
      return {
        kind: 'cubic',
        control1: roundPoint(segment.control1, round),
        control2: roundPoint(segment.control2, round),
        to: roundPoint(segment.to, round),
      };
    }
    case 'arc': {
      const sliced: Extract<PathCommand, { kind: 'arc' }> = {
        kind: 'arc',
        center: roundPoint(segment.center, round),
        radius: round(segment.radius),
        startAngle: segment.startAngleDeg,
        endAngle: segment.endAngleDeg,
      };
      if (segment.counterClockwise !== undefined) sliced.counterClockwise = segment.counterClockwise;

      return sliced;
    }
    case 'ellipseArc': {
      const sliced: Extract<PathCommand, { kind: 'ellipseArc' }> = {
        kind: 'ellipseArc',
        center: roundPoint(segment.center, round),
        radiusX: round(segment.radiusX),
        radiusY: round(segment.radiusY),
        startAngle: segment.startAngleDeg,
        endAngle: segment.endAngleDeg,
      };
      if (segment.rotationDeg !== undefined) sliced.rotation = segment.rotationDeg;
      if (segment.counterClockwise !== undefined) sliced.counterClockwise = segment.counterClockwise;

      return sliced;
    }
  }
};

/** 保留原曲线形状，输出给定参数区间的命令 */
export const sliceOccurrenceCommand = (
  occurrence: PathCommandOccurrence,
  fromParameter: number,
  toParameter: number,
  round: (value: number) => number,
): PathCommand => sliceCurveSegmentCommand(occurrence.metrics.segment, fromParameter, toParameter, round);

/**
 * 按绘制段均分参数采样参考路径，圆角路径按最终几何弧长采样
 * @param commands 参考路径命令
 * @param cornerRadius 圆角半径，大于零时应用圆角
 * @param position 归一化位置，有限值夹紧到 `[0, 1]`
 * @returns 采样结果。位置非有限、无绘制段或圆角路径总长过短时返回 `undefined`
 * @throws 曲线测量未收敛或累计长度非有限时抛出 `RetikzCoreError`
 */
export const samplePathRoute = (
  commands: ReadonlyArray<PathCommand>,
  cornerRadius: number,
  position: number,
): CurveSegmentSample | undefined => {
  if (!Number.isFinite(position)) return undefined;
  const t = clampUnit(position);
  const sourceStepIndexes = commands.map((_, index) => index);
  if (cornerRadius > 0) {
    const rounded = applyRoundedCorners({
      commands: [...commands],
      provenance: commands.map(command => command.kind),
      sourceStepIndexes,
      radius: cornerRadius,
    });
    return samplePathMetrics(buildPathMetrics(rounded.commands, rounded.sourceStepIndexes), t)?.sample;
  }
  const geometry = buildPathMetrics(commands, sourceStepIndexes);
  if (geometry.occurrences.length === 0) return undefined;
  const scaled = t * geometry.occurrences.length;
  const index = Math.min(Math.floor(scaled), geometry.occurrences.length - 1);
  return samplePathOccurrence(geometry.occurrences[index], t === 1 ? 1 : scaled - index);
};
