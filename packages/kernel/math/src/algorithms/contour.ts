import { DEFAULT_EPSILON } from '../constants';
import type { Position } from '../primitives';
import { alignAngleSweep, vector2 } from '../primitives';
import { intersectRayWithArc } from './arc-intersection';
import {
  createClampedFillet,
  resolveArcCounterClockwise,
  resolveTrimmedArcSweep,
  segmentEnd,
  segmentStart,
  solveFillet,
} from './contour-fillet';
import type { LineCurveSegment } from './curve';

/** 圆弧段：由圆心、半径、起止角（度）与扫描方向定义 */
export type ArcSegment = {
  /** 段类型标识 */
  kind: 'arc';
  /** 圆心坐标 `[x, y]` */
  center: Position;
  /** 圆弧半径（使用当前绘图坐标单位） */
  radius: number;
  /** 起始角（度；屏幕坐标系下 `0°` 指向 `+x`，`90°` 指向 `+y`） */
  startAngleDeg: number;
  /** 终止角（度） */
  endAngleDeg: number;
  /** 是否沿屏幕坐标系逆时针扫描；省略时由起止角大小关系决定（`endAngleDeg < startAngleDeg` 为逆时针） */
  counterClockwise?: boolean;
};

/** 轮廓段：组成开放或闭合轮廓的直线段或圆弧段 */
export type ContourSegment = LineCurveSegment | ArcSegment;

/** 渲染无关的轮廓路径命令，描述移动、直线、圆弧与闭合 */
export type ContourCommand =
  | {
      /** 移动到目标坐标，不绘制线段 */
      kind: 'move';
      /** 移动目标坐标 */
      to: Position;
    }
  | {
      /** 从当前点绘制直线到目标坐标 */
      kind: 'line';
      /** 直线终点坐标 */
      to: Position;
    }
  | {
      /** 绘制圆弧段 */
      kind: 'arc';
      /** 圆弧中心坐标 */
      center: Position;
      /** 圆弧半径（使用当前绘图坐标单位） */
      radius: number;
      /** 圆弧起始角（度；`0°` 指向 `+x`） */
      startAngleDeg: number;
      /** 圆弧终止角（度） */
      endAngleDeg: number;
      /** 是否沿屏幕坐标系逆时针扫描；省略时由起止角大小关系决定（`endAngleDeg < startAngleDeg` 为逆时针） */
      counterClockwise?: boolean;
    }
  | {
      /** 闭合当前轮廓子路径 */
      kind: 'close';
    };

/** 轮廓接缝处的圆角（fillet）求解结果 */
export type FilletSolution = {
  /** 前段切点（前段裁短后的新终点） */
  tangentInPoint: Position;
  /** 后段切点（后段裁短后的新起点） */
  tangentOutPoint: Position;
  /** 圆角圆心坐标 */
  center: Position;
  /** 实际生效的圆角半径（可能因相邻段长度不足而小于请求半径） */
  radius: number;
  /** 圆角弧起始角（度，从 `center` 指向 `tangentInPoint`） */
  startAngleDeg: number;
  /** 圆角弧终止角（度，从 `center` 指向 `tangentOutPoint`） */
  endAngleDeg: number;
  /** 圆角弧是否沿屏幕坐标系逆时针扫描 */
  counterClockwise: boolean;
  /** 为 `true` 时表示可用空间不足以倒角，该接缝保留原尖角 */
  isClampedToZero: boolean;
};

/** emit 单段主体（line → line 命令到 end；arc → 裁剪角度的 arc 命令到 end），起点由调用方先 move/前段给出 */
const emitSegmentBody = (
  seg: ContourSegment,
  end: Position,
  commands: Array<ContourCommand>,
  prevFillet?: FilletSolution,
  thisFillet?: FilletSolution,
): void => {
  if (seg.kind === 'line') {
    commands.push({ kind: 'line', to: end });
    return;
  }

  const trimmed = resolveTrimmedArcSweep(seg, prevFillet, thisFillet);
  commands.push({
    kind: 'arc',
    center: seg.center,
    radius: seg.radius,
    startAngleDeg: trimmed.startAngleDeg,
    endAngleDeg: trimmed.endAngleDeg,
    counterClockwise: seg.counterClockwise,
  });
};

/**
 * 按顶点顺序构造闭合有向线段环，末段连接最后一个顶点与首个顶点
 * @description 空数组返回空数组；单顶点产生自连接线段，双顶点产生方向相反的两段。保留输入绕向与重复顶点，线段端点直接复用输入坐标引用
 * @param vertices 按边界顺序排列的顶点列表
 * @returns 首尾相接的有向直线段数组
 */
export const verticesToSegments = (vertices: Array<Position>): Array<LineCurveSegment> =>
  vertices.map((from, index) => ({ kind: 'line', from, to: vertices[(index + 1) % vertices.length] }));

/**
 * 为轮廓的每个接缝求解相切圆角
 * @description 返回数组与接缝一一对应：下标 `i` 对应第 `i` 段终点与下一段起点之间的接缝。相邻段空间不足时会自动夹紧半径（极端情况标记 `isClampedToZero: true` 保留尖角）。当 `closed` 为 `false` 时，末位补充 `isClampedToZero: true` 占位，使返回长度恒等于 `segments.length`，便于直接传给 `buildContourCommands` 与 `intersectContourRay`
 * @param segments 连续的轮廓段序列
 * @param cornerRadius 期望圆角半径；省略、不大于 0 或段数少于 2 时返回空数组
 * @param closed 是否为闭合轮廓（闭合时包含末段与首段的环绕接缝），默认 `true`
 * @returns 各接缝的圆角求解列表；遇到需要倒角的圆弧-圆弧接缝时返回 `undefined`
 * @example
 * ```ts
 * import { buildContourCommands, solveContourFillets, verticesToSegments } from '@retikz/math';
 *
 * const segments = verticesToSegments([[0, 0], [100, 0], [100, 60], [0, 60]]);
 * const fillets = solveContourFillets(segments, 8) ?? [];
 * const commands = buildContourCommands(segments, fillets);
 * ```
 */
export const solveContourFillets = (
  segments: Array<ContourSegment>,
  cornerRadius?: number,
  closed = true,
): Array<FilletSolution> | undefined => {
  if (cornerRadius === undefined || !Number.isFinite(cornerRadius) || cornerRadius <= 0 || segments.length < 2)
    return [];

  const n = segments.length;
  const seamLimit = closed ? n : n - 1;
  for (let i = 0; i < seamLimit; i++) {
    if (segments[i].kind === 'arc' && segments[(i + 1) % n].kind === 'arc') return undefined;
  }

  const out: Array<FilletSolution> = new Array<FilletSolution>(n);

  for (let i = 0; i < n; i++) {
    if (!closed && i === n - 1) {
      out[i] = createClampedFillet(segmentEnd(segments[i]));
      continue;
    }

    out[i] = solveFillet(segments[i], segments[(i + 1) % n], cornerRadius);
  }

  return out;
};

/**
 * 将轮廓段与已求解的圆角组装为渲染无关的路径命令序列
 * @description `fillets` 为空时直接输出原轮廓；非空时须与同一 `segments` 和 `closed` 配对（由 `solveContourFillets` 生成），逐段裁剪并在未夹零的接缝处插入圆角弧
 * @param segments 轮廓段序列
 * @param fillets 各接缝的圆角解列表，默认 `[]`
 * @param closed 是否在末尾追加 `close` 命令，默认 `true`
 * @returns 轮廓路径命令序列；`segments` 为空时返回空数组
 */
export const buildContourCommands = (
  segments: Array<ContourSegment>,
  fillets: Array<FilletSolution> = [],
  closed = true,
): Array<ContourCommand> => {
  const n = segments.length;
  if (n === 0) return [];

  if (fillets.length === 0) {
    const commands: Array<ContourCommand> = [];
    segments.forEach((seg, i) => {
      if (i === 0) commands.push({ kind: 'move', to: segmentStart(seg) });
      emitSegmentBody(seg, segmentEnd(seg), commands);
    });
    if (closed) commands.push({ kind: 'close' });

    return commands;
  }

  const commands: Array<ContourCommand> = [];

  for (let i = 0; i < n; i++) {
    const seg = segments[i];
    const prevFillet = fillets[(i - 1 + n) % n];
    const thisFillet = fillets[i];
    const start = prevFillet.isClampedToZero ? segmentStart(seg) : prevFillet.tangentOutPoint;
    const end = thisFillet.isClampedToZero ? segmentEnd(seg) : thisFillet.tangentInPoint;
    if (i === 0) commands.push({ kind: 'move', to: start });
    emitSegmentBody(seg, end, commands, prevFillet, thisFillet);
    if (!thisFillet.isClampedToZero) {
      commands.push({
        kind: 'arc',
        center: thisFillet.center,
        radius: thisFillet.radius,
        startAngleDeg: thisFillet.startAngleDeg,
        endAngleDeg: thisFillet.endAngleDeg,
        counterClockwise: thisFillet.counterClockwise,
      });
    }
  }

  if (closed) commands.push({ kind: 'close' });

  return commands;
};

/**
 * 计算从起点射向目标点的射线与轮廓（含可选圆角）的最近正向交点
 * @description 射线方向为 `toward - rayOrigin`；`fillets` 为空时直接与原轮廓求交，非空时与圆角裁剪后的有效段及圆角弧求交，返回沿射线最近的正向交点
 * @param segments 轮廓段序列
 * @param rayOrigin 射线起点坐标
 * @param toward 射线指向的目标点坐标（与 `rayOrigin` 重合时返回 `undefined`）
 * @param fillets 与 `segments` 配对的圆角求解列表，默认 `[]`
 * @returns 最近正向交点坐标；无交点或方向退化时返回 `undefined`
 */
export const intersectContourRay = (
  segments: Array<ContourSegment>,
  rayOrigin: Position,
  toward: Position,
  fillets: Array<FilletSolution> = [],
): Position | undefined => {
  const rawDirection: Position = [toward[0] - rayOrigin[0], toward[1] - rayOrigin[1]];
  const directionLength = vector2.length(rawDirection);
  if (directionLength < 1e-12) return undefined;

  const direction: Position = [rawDirection[0] / directionLength, rawDirection[1] / directionLength];

  const n = segments.length;
  let best = Infinity;

  const considerLine = (a: Position, b: Position): void => {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const det = direction[0] * -ey - -ex * direction[1];
    if (Math.abs(det) < 1e-12) return;

    const ax = a[0] - rayOrigin[0];
    const ay = a[1] - rayOrigin[1];
    const s = (ax * -ey - -ex * ay) / det;
    const t = (direction[0] * ay - ax * direction[1]) / det;
    if (s <= DEFAULT_EPSILON || s >= best) return;
    if (t >= -DEFAULT_EPSILON && t <= 1 + DEFAULT_EPSILON) best = s;
  };

  const considerArc = (center: Position, radius: number, startAngle: number, endAngle: number, ccw: boolean): void => {
    const aligned = alignAngleSweep(startAngle, endAngle, ccw);
    const hits = intersectRayWithArc({
      origin: rayOrigin,
      direction,
      center,
      radius,
      startAngleDeg: aligned.start,
      endAngleDeg: aligned.end,
    });

    for (const s of hits) {
      if (s > DEFAULT_EPSILON && s < best) best = s;
    }
  };

  if (fillets.length === 0) {
    for (let i = 0; i < n; i++) {
      const seg = segments[i];
      if (seg.kind === 'line') considerLine(seg.from, seg.to);
      else considerArc(seg.center, seg.radius, seg.startAngleDeg, seg.endAngleDeg, resolveArcCounterClockwise(seg));
    }
  } else {
    for (let i = 0; i < n; i++) {
      const seg = segments[i];
      const prevFillet = fillets[(i - 1 + n) % n];
      const thisFillet = fillets[i];
      const start = prevFillet.isClampedToZero ? segmentStart(seg) : prevFillet.tangentOutPoint;
      const end = thisFillet.isClampedToZero ? segmentEnd(seg) : thisFillet.tangentInPoint;
      if (seg.kind === 'line') {
        considerLine(start, end);
      } else {
        const trimmed = resolveTrimmedArcSweep(seg, prevFillet, thisFillet);
        if (Math.abs(trimmed.endAngleDeg - trimmed.startAngleDeg) > DEFAULT_EPSILON) {
          considerArc(
            seg.center,
            seg.radius,
            trimmed.startAngleDeg,
            trimmed.endAngleDeg,
            resolveArcCounterClockwise(seg),
          );
        }
      }

      if (!thisFillet.isClampedToZero) {
        considerArc(
          thisFillet.center,
          thisFillet.radius,
          thisFillet.startAngleDeg,
          thisFillet.endAngleDeg,
          thisFillet.counterClockwise,
        );
      }
    }
  }

  return !Number.isFinite(best) ? undefined : [rayOrigin[0] + direction[0] * best, rayOrigin[1] + direction[1] * best];
};
