import type { PathCommand } from '@retikz/core';
import { commandArcPointAt, commandArcSweep } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';
import { curve, DEFAULT_EPSILON, isFiniteNumber, isFinitePoint, point } from '@retikz/math';

import { RetikzPlotError } from '../../error';
import type { CoordinateGridLineContext, CoordinateGuideCapability } from '../guide';
import { DEFAULT_CURVE_SAMPLES } from './cell';
import type { CoordinateFrame, DimensionRole, PolylineProjectionOptions, SegmentProjectionOptions } from './types';

/** 采样点列折叠为单段直线允许的最大垂距误差（user units） */
const COLLINEAR_TOLERANCE = 1e-3;

/** 坐标曲线采样与拟合选项 */
export type SampleCurveCommandsOptions = Readonly<{
  /**
   * 起止端点之间的内部采样点数（非负有限整数）
   * @default 16
   */
  samples?: number;
  /**
   * 采样点列的拟合策略：`'smooth'` 在开放单调共线时折叠为单段 `line`、非共线时用向心 Catmull-Rom 拟合为 `cubic` 贝塞尔链；`'polyline'` 直接输出全部采样点的折线 `line` 序列
   * @default 'smooth'
   */
  fit?: 'smooth' | 'polyline';
  /**
   * 是否按周期闭合环拟合（首尾使用循环切向并追加 `close` 命令）
   * @default false
   */
  closed?: boolean;
}>;

/** 校验并解析 `arc` / `ellipseArc` 命令的规范化几何参数与起止端点；非法参数时返回 `null` */
export type ResolvedArcCommandGeometry = Readonly<{
  center: Position;
  radiusX: number;
  radiusY: number;
  rotation: number;
  startAngle: number;
  endAngle: number;
  start: Position;
  end: Position;
  isCircle: boolean;
}>;

/** 二维默认网格解析得到的正交角色与跨度结果 */
export type DefaultGridSpanResolution = Readonly<{
  otherRole: DimensionRole;
  otherRange: NumericRange | null;
}>;

const isCollinearMonotonic = (points: ReadonlyArray<Position>): boolean => {
  if (points.length < 2) return false;
  const first = points[0];
  const last = points[points.length - 1];
  const dx = last[0] - first[0];
  const dy = last[1] - first[1];
  const length = Math.hypot(dx, dy);
  if (length <= DEFAULT_EPSILON) return false;

  const ux = dx / length;
  const uy = dy / length;
  let prevProjection = 0;

  for (let index = 1; index < points.length - 1; index += 1) {
    const px = points[index][0] - first[0];
    const py = points[index][1] - first[1];
    const perpendicular = Math.abs(px * uy - py * ux);
    if (perpendicular > COLLINEAR_TOLERANCE) return false;
    const projection = px * ux + py * uy;
    if (projection < prevProjection - DEFAULT_EPSILON || projection > length + DEFAULT_EPSILON) return false;
    if (projection > prevProjection) prevProjection = projection;
  }

  return true;
};

const areMappedVerticesEqual = (left: ReadonlyArray<number>, right: ReadonlyArray<number>): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (Math.abs(left[index] - right[index]) > DEFAULT_EPSILON) return false;
  }
  return true;
};

const isFiniteRoleVector = (values: ReadonlyArray<number>, expectedLength: number): boolean => {
  if (values.length !== expectedLength) return false;
  for (let index = 0; index < expectedLength; index += 1) {
    if (!isFiniteNumber(values[index])) return false;
  }
  return true;
};

const buildRunCommands = (
  run: ReadonlyArray<Position>,
  fit: 'smooth' | 'polyline',
  closed: boolean,
): Array<PathCommand> | null => {
  if (run.length < 2) return null;

  if (closed) {
    const ring =
      point.distance(run[0], run[run.length - 1]) <= DEFAULT_EPSILON ? run.slice(0, run.length - 1) : [...run];
    if (ring.length < 2) return null;
    if (fit === 'polyline' || ring.length < 3) return pointsToLineCommands(ring, true);

    const last = ring[ring.length - 1];
    const wrapped = [last, ...ring, ring[0], ring[1]];
    const segments = curve.catmullRomToCubic(wrapped, 1).slice(1, ring.length + 1);
    const commands: Array<PathCommand> = [{ kind: 'move', to: [ring[0][0], ring[0][1]] }];
    for (const segment of segments) {
      commands.push({
        kind: 'cubic',
        control1: segment.control1,
        control2: segment.control2,
        to: segment.to,
      });
    }
    commands.push({ kind: 'close' });
    return commands;
  }

  if (fit === 'polyline') return pointsToLineCommands(run, false);

  if (run.length === 2 || isCollinearMonotonic(run)) {
    const first = run[0];
    const last = run[run.length - 1];
    return [
      { kind: 'move', to: [first[0], first[1]] },
      { kind: 'line', to: [last[0], last[1]] },
    ];
  }

  const segments = curve.catmullRomToCubic([...run], 1);
  if (segments.length === 0) return null;
  const commands: Array<PathCommand> = [{ kind: 'move', to: [run[0][0], run[0][1]] }];
  for (const segment of segments) {
    commands.push({
      kind: 'cubic',
      control1: segment.control1,
      control2: segment.control2,
      to: segment.to,
    });
  }
  return commands;
};

/** 校验 `arc` 或 `ellipseArc` 路径命令并委托 Core 弧原语计算对齐扫角与精确起止点；参数非法时返回 `null` */
export const resolveArcCommandGeometry = (
  command: Extract<PathCommand, { kind: 'arc' | 'ellipseArc' }>,
): ResolvedArcCommandGeometry | null => {
  if (!isFinitePoint(command.center) || !isFiniteNumber(command.startAngle) || !isFiniteNumber(command.endAngle)) {
    return null;
  }
  const center: Position = [command.center[0], command.center[1]];
  if (command.kind === 'arc') {
    if (!isFiniteNumber(command.radius) || command.radius <= 0) return null;
    const sweep = commandArcSweep(command);
    return {
      center,
      radiusX: command.radius,
      radiusY: command.radius,
      rotation: 0,
      startAngle: sweep.start,
      endAngle: sweep.end,
      start: commandArcPointAt(command, sweep.start),
      end: commandArcPointAt(command, sweep.end),
      isCircle: true,
    };
  }
  if (
    !isFiniteNumber(command.radiusX) ||
    command.radiusX <= 0 ||
    !isFiniteNumber(command.radiusY) ||
    command.radiusY <= 0 ||
    (command.rotation !== undefined && !isFiniteNumber(command.rotation))
  ) {
    return null;
  }
  const sweep = commandArcSweep(command);
  return {
    center,
    radiusX: command.radiusX,
    radiusY: command.radiusY,
    rotation: command.rotation ?? 0,
    startAngle: sweep.start,
    endAngle: sweep.end,
    start: commandArcPointAt(command, sweep.start),
    end: commandArcPointAt(command, sweep.end),
    isCircle: false,
  };
};

/** 将有序屏幕顶点列表直接组装为 `move` + `line` (+ 可选 `close`) 命令序列；不足 2 点返回 `null` */
export const pointsToLineCommands = (points: ReadonlyArray<Position>, closed = false): Array<PathCommand> | null => {
  if (points.length < 2) return null;
  const commands: Array<PathCommand> = [{ kind: 'move', to: [points[0][0], points[0][1]] }];
  for (let index = 1; index < points.length; index += 1) {
    commands.push({ kind: 'line', to: [points[index][0], points[index][1]] });
  }
  if (closed) commands.push({ kind: 'close' });
  return commands;
};

/**
 * 沿参数区间 `[0, 1]` 采样投影函数并生成 Core `PathCommand` 曲线序列
 * @description 遇中间非有限或 `null` 采样点时按连续有效段切分独立开放子路径而不跨空洞连弦；有效段不足 2 点或退化为单点时返回 `null`；`'smooth'` 模式下开放单调共线段自动折叠为单段 `line`，非共线段以向心 Catmull-Rom 拟合为 `cubic` 链
 * @param samplePoint 接收归一化参数 `t ∈ [0, 1]` 并返回屏幕坐标或 `null` 的采样函数
 * @param options 可选内部采样数、拟合策略与周期闭合标志
 * @returns Core `PathCommand` 序列；无可绘几何时返回 `null`
 * @throws {RetikzPlotError} 当 `options.samples` 不是非负有限整数时抛出
 */
export const sampleCurveCommands = (
  samplePoint: (t: number) => Position | null,
  options?: SampleCurveCommandsOptions,
): Array<PathCommand> | null => {
  const samples = options?.samples ?? DEFAULT_CURVE_SAMPLES;
  if (!Number.isSafeInteger(samples) || samples < 0) {
    throw new RetikzPlotError(`plot: sampleCurveCommands samples must be a non-negative integer, got ${samples}`);
  }

  const fit = options?.fit ?? 'smooth';
  const closed = options?.closed === true;
  const totalSteps = samples + 1;
  const runs: Array<Array<Position>> = [];
  let currentRun: Array<Position> = [];
  let hasGap = false;

  for (let step = 0; step <= totalSteps; step += 1) {
    const candidate = samplePoint(step / totalSteps);
    if (isFinitePoint(candidate)) {
      const prev = currentRun.at(-1);
      if (prev === undefined || point.distance(prev, candidate) > DEFAULT_EPSILON) {
        currentRun.push([candidate[0], candidate[1]]);
      }
    } else {
      hasGap = true;
      if (currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }
    }
  }
  if (currentRun.length > 0) runs.push(currentRun);

  const closeSingleRun = closed && !hasGap && runs.length === 1;
  const commands: Array<PathCommand> = [];

  for (const run of runs) {
    const runCommands = buildRunCommands(run, fit, closeSingleRun);
    if (runCommands !== null) {
      for (const command of runCommands) commands.push(command);
    }
  }

  return commands.length > 0 ? commands : null;
};

/** 将多段 `PathCommand` 序列首尾无缝拼接为连续子路径；仅在段边界对重合 `move` 去重，保留段内显式 `move` 与弧起点跳变作为独立子路径，仅在单一未断开子路径上响应 `closed` */
export const stitchPathCommands = (
  segments: ReadonlyArray<ReadonlyArray<PathCommand> | null>,
  closed = false,
): Array<PathCommand> | null => {
  const result: Array<PathCommand> = [];
  let cursor: Position | null = null;
  let subpathStart: Position | null = null;
  let subpathCount = 0;
  let hadGap = false;
  let drawable = false;

  for (const segment of segments) {
    if (segment === null || segment.length === 0) {
      hadGap = true;
      cursor = null;
      subpathStart = null;
      continue;
    }

    for (let commandIndex = 0; commandIndex < segment.length; commandIndex += 1) {
      const command = segment[commandIndex];
      const atSegmentBoundary = commandIndex === 0;
      switch (command.kind) {
        case 'move': {
          if (!isFinitePoint(command.to)) {
            hadGap = true;
            cursor = null;
            subpathStart = null;
            break;
          }
          const to: Position = [command.to[0], command.to[1]];
          if (atSegmentBoundary && cursor !== null && point.distance(cursor, to) <= DEFAULT_EPSILON) {
            break;
          }
          result.push({ kind: 'move', to });
          cursor = to;
          subpathStart = to;
          subpathCount += 1;
          break;
        }
        case 'line': {
          if (cursor === null || !isFinitePoint(command.to)) {
            hadGap = true;
            cursor = null;
            subpathStart = null;
            break;
          }
          const to: Position = [command.to[0], command.to[1]];
          result.push({ kind: 'line', to });
          cursor = to;
          drawable = true;
          break;
        }
        case 'quad': {
          if (cursor === null || !isFinitePoint(command.control) || !isFinitePoint(command.to)) {
            hadGap = true;
            cursor = null;
            subpathStart = null;
            break;
          }
          const to: Position = [command.to[0], command.to[1]];
          result.push({ kind: 'quad', control: [command.control[0], command.control[1]], to });
          cursor = to;
          drawable = true;
          break;
        }
        case 'cubic': {
          if (
            cursor === null ||
            !isFinitePoint(command.control1) ||
            !isFinitePoint(command.control2) ||
            !isFinitePoint(command.to)
          ) {
            hadGap = true;
            cursor = null;
            subpathStart = null;
            break;
          }
          const to: Position = [command.to[0], command.to[1]];
          result.push({
            kind: 'cubic',
            control1: [command.control1[0], command.control1[1]],
            control2: [command.control2[0], command.control2[1]],
            to,
          });
          cursor = to;
          drawable = true;
          break;
        }
        case 'arc':
        case 'ellipseArc': {
          const arc = resolveArcCommandGeometry(command);
          if (arc === null) {
            hadGap = true;
            cursor = null;
            subpathStart = null;
            break;
          }
          if (cursor === null || (atSegmentBoundary && point.distance(cursor, arc.start) > DEFAULT_EPSILON)) {
            result.push({ kind: 'move', to: arc.start });
            subpathStart = arc.start;
            subpathCount += 1;
          }
          result.push(command);
          cursor = arc.end;
          drawable = true;
          break;
        }
        case 'close': {
          if (cursor !== null && subpathStart !== null) {
            result.push({ kind: 'close' });
            cursor = subpathStart;
          }
          break;
        }
      }
    }
  }

  if (!drawable || result.length === 0) return null;
  if (closed && !hadGap && subpathCount === 1 && result[result.length - 1].kind !== 'close') {
    result.push({ kind: 'close' });
  }
  return result;
};

/** 解析二维默认网格所依赖的正交角色及其有效跨度（供公共网格投影与管线发射共用单一事实源） */
export const resolveDefaultGridSpan = (
  frame: CoordinateFrame,
  role: DimensionRole,
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>,
): DefaultGridSpanResolution | null => {
  if (frame.roles.length !== 2) return null;
  const [firstRole, secondRole] = frame.roles;
  if (role !== firstRole && role !== secondRole) return null;
  const otherRole = role === firstRole ? secondRole : firstRole;
  const candidate = roleRanges?.[otherRole] ?? frame.roleScales?.[otherRole]?.range();
  const otherRange =
    candidate !== undefined && isFiniteNumber(candidate[0]) && isFiniteNumber(candidate[1]) ? candidate : null;
  return { otherRole, otherRange };
};

/**
 * 判断坐标帧是否支持任意维度映射空间线段投影
 * @description 坐标帧显式提供 `projectSegment` 时返回 `true`；否则在未显式禁用 `supportsSegmentProjection: false` 且具备 `projectMappedRoles` 时启用默认参数采样与曲线拟合兜底
 * @param frame 待检查的运行时坐标帧
 * @returns 是否可通过 `projectCoordinateSegment` 投影映射角色空间线段
 */
export const canProjectSegment = (frame: CoordinateFrame): boolean =>
  frame.projectSegment !== undefined ||
  (frame.supportsSegmentProjection !== false && frame.projectMappedRoles !== undefined);

/**
 * 将任意维度映射角色空间线段 `from → to` 投影为 Core `PathCommand` 序列
 * @description 优先调用坐标帧自带的闭式或自定义 `projectSegment`；未提供时对满足 `canProjectSegment` 的坐标帧执行线性参数插值采样，共线时自动折叠为单段 `line`，非共线时以向心 Catmull-Rom 拟合为平滑 `cubic` 链
 * @param frame 当前运行时坐标帧
 * @param from 起点映射角色向量（长度须与 `frame.roles` 一致）
 * @param to 终点映射角色向量（长度须与 `frame.roles` 一致）
 * @param options 可选坐标系线段投影覆盖参数
 * @returns 投影后的 Core `PathCommand` 序列；维度不匹配、端点不可投影或退化时返回 `null`
 * @throws {RetikzPlotError} 当坐标帧不支持线段投影时抛出
 */
export const projectCoordinateSegment = (
  frame: CoordinateFrame,
  from: ReadonlyArray<number>,
  to: ReadonlyArray<number>,
  options?: SegmentProjectionOptions,
): ReadonlyArray<PathCommand> | null => {
  const roleCount = frame.roles.length;
  if (frame.projectSegment !== undefined) {
    if (!isFiniteRoleVector(from, roleCount) || !isFiniteRoleVector(to, roleCount)) return null;
    return frame.projectSegment(from, to, options);
  }

  const projectMappedRoles = frame.projectMappedRoles;
  if (!canProjectSegment(frame) || projectMappedRoles === undefined) {
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" does not support segment projection`);
  }
  if (!isFiniteRoleVector(from, roleCount) || !isFiniteRoleVector(to, roleCount)) return null;

  const startPoint = projectMappedRoles(from);
  const endPoint = projectMappedRoles(to);
  if (!isFinitePoint(startPoint) || !isFinitePoint(endPoint)) return null;

  const scratch = new Array<number>(roleCount);
  return sampleCurveCommands(t => {
    if (t === 0) return startPoint;
    if (t === 1) return endPoint;
    for (let index = 0; index < roleCount; index += 1) {
      scratch[index] = from[index] + (to[index] - from[index]) * t;
    }
    return projectMappedRoles(scratch);
  });
};

/**
 * 判断坐标帧是否支持折线投影
 * @description 坐标帧显式提供 `projectPolyline` 或满足 `canProjectSegment` 时返回 `true`
 * @param frame 待检查的运行时坐标帧
 * @returns 是否可通过 `projectCoordinatePolyline` 投影有序映射角色顶点序列
 */
export const canProjectPolyline = (frame: CoordinateFrame): boolean =>
  frame.projectPolyline !== undefined || canProjectSegment(frame);

/**
 * 将任意维度映射角色空间有序顶点序列投影为连续 Core `PathCommand` 序列
 * @description 优先调用坐标帧自带的 `projectPolyline`；未提供时逐段委托 `projectCoordinateSegment`（自动跳过经校验的零长度重复顶点）并将各段首尾无缝拼接为连续子路径，`options.closed` 为 `true` 时闭合回连首点并追加 `close`
 * @param frame 当前运行时坐标帧
 * @param vertices 有序映射角色顶点序列
 * @param options 可选闭合标志与坐标系投影覆盖参数
 * @returns 投影后的 Core `PathCommand` 序列；顶点不足 2 个或无可绘段时返回 `null`
 * @throws {RetikzPlotError} 当坐标帧不支持折线投影时抛出
 */
export const projectCoordinatePolyline = (
  frame: CoordinateFrame,
  vertices: ReadonlyArray<ReadonlyArray<number>>,
  options?: PolylineProjectionOptions,
): ReadonlyArray<PathCommand> | null => {
  if (!canProjectPolyline(frame)) {
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" does not support polyline projection`);
  }
  if (vertices.length < 2) return null;
  if (frame.projectPolyline !== undefined) return frame.projectPolyline(vertices, options);

  const roleCount = frame.roles.length;
  const segmentOptions = options?.params === undefined ? undefined : { params: options.params };
  const closed = options?.closed === true;
  const projectedSegments: Array<ReadonlyArray<PathCommand> | null> = [];

  for (let index = 1; index < vertices.length; index += 1) {
    const prev = vertices[index - 1];
    const next = vertices[index];
    if (
      isFiniteRoleVector(prev, roleCount) &&
      isFiniteRoleVector(next, roleCount) &&
      areMappedVerticesEqual(prev, next)
    ) {
      continue;
    }
    projectedSegments.push(projectCoordinateSegment(frame, prev, next, segmentOptions));
  }
  if (closed) {
    const first = vertices[0];
    const last = vertices[vertices.length - 1];
    if (
      !isFiniteRoleVector(first, roleCount) ||
      !isFiniteRoleVector(last, roleCount) ||
      !areMappedVerticesEqual(last, first)
    ) {
      projectedSegments.push(projectCoordinateSegment(frame, last, first, segmentOptions));
    }
  }

  return stitchPathCommands(projectedSegments, closed);
};

/**
 * 判断坐标系是否具备网格线投影能力
 * @description `guides.projectGridLine === null` 返回 `false`；提供函数时返回 `true`；省略时对满足 `canProjectSegment` 的二维坐标帧返回 `true`
 * @param frame 当前运行时坐标帧
 * @param guides 可选的坐标系空间引导几何能力
 * @returns 是否可通过 `projectCoordinateGridLine` 投影单条网格线
 */
export const canProjectGridLine = (
  frame: CoordinateFrame,
  guides?: Pick<CoordinateGuideCapability, 'projectGridLine'>,
): boolean => {
  if (guides?.projectGridLine === null) return false;
  if (typeof guides?.projectGridLine === 'function') return true;
  return frame.roles.length === 2 && canProjectSegment(frame);
};

/**
 * 将单条网格线投影为 Core `PathCommand` 序列
 * @description 按四级优先级调度：`guides.projectGridLine === null` 直接返回 `null`；提供函数时调用并包装非 `RetikzPlotError` 异常；省略时对满足 `canProjectSegment` 的二维坐标帧固定 `context.role` 并沿唯一正交角色跨度投影（优先继承 `frame.projectSegment`，循环正交角色自动周期闭合）；不支持时抛出 `RetikzPlotError`
 * @param frame 当前运行时坐标帧
 * @param guides 可选的坐标系空间引导几何能力
 * @param context 单条网格线的角色、输出空间投影坐标与可选跨度覆盖
 * @returns 网格线 Core `PathCommand` 序列；该位置无可绘网格线或缺少正交跨度时返回 `null`
 * @throws {RetikzPlotError} 当坐标系不具备网格线投影能力或自定义回调抛错时抛出
 */
export const projectCoordinateGridLine = (
  frame: CoordinateFrame,
  guides: Pick<CoordinateGuideCapability, 'projectGridLine'> | undefined,
  context: CoordinateGridLineContext,
): ReadonlyArray<PathCommand> | null => {
  if (guides?.projectGridLine === null) return null;
  if (typeof guides?.projectGridLine === 'function') {
    try {
      return guides.projectGridLine(context);
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: coordinate "${frame.type}" guides.projectGridLine failed`, { cause });
    }
  }
  if (frame.roles.length !== 2 || !canProjectSegment(frame)) {
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" does not support grid line projection`);
  }
  if (!isFiniteNumber(context.coordinate)) return null;

  const spanResolution = resolveDefaultGridSpan(frame, context.role, context.roleRanges);
  if (spanResolution === null || spanResolution.otherRange === null) return null;

  const { otherRole, otherRange } = spanResolution;
  const isFirstRole = context.role === frame.roles[0];
  const from: ReadonlyArray<number> = isFirstRole
    ? [context.coordinate, otherRange[0]]
    : [otherRange[0], context.coordinate];
  const to: ReadonlyArray<number> = isFirstRole
    ? [context.coordinate, otherRange[1]]
    : [otherRange[1], context.coordinate];

  if (frame.projectSegment !== undefined) return frame.projectSegment(from, to);

  const projectMappedRoles = frame.projectMappedRoles;
  if (projectMappedRoles === undefined) return null;
  const isCyclic = frame.adjustmentBoundary?.isCyclic(otherRole) === true;
  const span = otherRange[1] - otherRange[0];
  const scratch: [number, number] = [0, 0];

  return sampleCurveCommands(
    t => {
      const otherValue = otherRange[0] + span * t;
      if (isFirstRole) {
        scratch[0] = context.coordinate;
        scratch[1] = otherValue;
      } else {
        scratch[0] = otherValue;
        scratch[1] = context.coordinate;
      }
      return projectMappedRoles(scratch);
    },
    isCyclic ? { closed: true } : undefined,
  );
};
