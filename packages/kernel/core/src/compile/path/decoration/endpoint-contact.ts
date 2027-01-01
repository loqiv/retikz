import type { CurveSegment } from '@retikz/math';
import { DEG_TO_RAD, RAD_TO_DEG, curve, point, vector2 } from '@retikz/math';

import { commandArcSweep, commandEndpoint, getPathArrowPlacement } from '../../../contract';
import type { CompiledArrowEnd, PathCommand } from '../../../contract';
import type { IRPosition } from '../../../schemas';
import { curveSegmentOfCommand, roundPoint, sampleCurveSegment, sliceCurveSegmentCommand } from '../geometry';

/** 路径首尾箭头 */
export type CompiledEndpointArrows = {
  /** 首端箭头及其局部几何 */
  arrowStart?: CompiledArrowEnd;
  /** 末端箭头及其局部几何 */
  arrowEnd?: CompiledArrowEnd;
};

/** 端点接触查找所需的轻量绘制段（不预计算弧长积分） */
type DrawableSegment = Readonly<{
  command: PathCommand;
  commandIndex: number;
  from: IRPosition;
  to: IRPosition;
  segment: CurveSegment;
}>;

/** 接合点在原始路径中的参数位置 */
type EndpointContact = {
  /** 命中绘制段 */
  segment: DrawableSegment;
  /** 接合点的曲线参数 */
  parameter: number;
  /** 接合点坐标 */
  position: IRPosition;
  /** 从接合点向外指向目标的方向 */
  direction: IRPosition;
  /** 路径不足以容纳箭头时的等比缩放 */
  scale: number;
};

/** 箭头相对最终线段的接触补偿 */
type PathEndpointPlacement = {
  /** 相对最终切线的弧度旋转 */
  angle: number;
  /** 短路径所需的等比缩放 */
  scale: number;
};

/** undefined 表示无需补偿，null 表示端点不可绘制 */
export type PathEndpointPlacements = {
  /** 首端接触补偿 */
  start?: PathEndpointPlacement | null;
  /** 末端接触补偿 */
  end?: PathEndpointPlacement | null;
};

/** 路径首尾接合截取所需的线宽、回缩系数与取整上下文 */
type EndpointContactShortenContext = Readonly<{
  /** 起点接合长度的线宽系数 */
  shrinkStart: number;
  /** 终点接合长度的线宽系数 */
  shrinkEnd: number;
  /** 路径线宽 */
  strokeWidth: number;
  /** 输出坐标精度 */
  round: (value: number) => number;
  /** 为 true 时在截取与输出阶段统一舍入未舍入输入命令，避免预先整组克隆 */
  roundCommands?: boolean;
}>;

/** 首尾接合截取的纯函数输出 */
export type ShortenedEndpointResult = {
  /** 截取并舍入后的路径命令 */
  commands: Array<PathCommand>;
  /** 首尾端点的角度与缩放接触补偿 */
  contacts: PathEndpointPlacements;
};

/** Scene 输出边界统一舍入，定位与圆角始终消费未舍入几何 */
export const roundPathCommand = (command: PathCommand, round: (value: number) => number): PathCommand => {
  switch (command.kind) {
    case 'close':
      return command;
    case 'move':
    case 'line':
      return { ...command, to: roundPoint(command.to, round) };
    case 'quad':
      return { ...command, to: roundPoint(command.to, round), control: roundPoint(command.control, round) };
    case 'cubic':
      return {
        ...command,
        to: roundPoint(command.to, round),
        control1: roundPoint(command.control1, round),
        control2: roundPoint(command.control2, round),
      };
    case 'arc':
      return { ...command, center: roundPoint(command.center, round), radius: round(command.radius) };
    case 'ellipseArc':
      return {
        ...command,
        center: roundPoint(command.center, round),
        radiusX: round(command.radiusX),
        radiusY: round(command.radiusY),
      };
  }
};

/** 轻量判断单段曲线长度是否大于退化阈值，无需构建数值弧长模型 */
const isNonDegenerateDrawable = ({ command, segment }: DrawableSegment): boolean => {
  switch (segment.kind) {
    case 'line':
      return point.distance(segment.from, segment.to) > 1e-10;
    case 'quadraticBezier':
      return point.distance(segment.from, segment.to) > 1e-10 || point.distance(segment.from, segment.control) > 1e-10;
    case 'cubicBezier':
      return (
        point.distance(segment.from, segment.to) > 1e-10 ||
        point.distance(segment.from, segment.control1) > 1e-10 ||
        point.distance(segment.from, segment.control2) > 1e-10
      );
    case 'arc': {
      if (command.kind !== 'arc') return false;
      const sweep = commandArcSweep(command);
      return segment.radius * Math.abs((sweep.end - sweep.start) * DEG_TO_RAD) > 1e-10;
    }
    case 'ellipseArc': {
      if (command.kind !== 'ellipseArc') return false;
      const sweep = commandArcSweep(command);
      return Math.max(segment.radiusX, segment.radiusY) * Math.abs((sweep.end - sweep.start) * DEG_TO_RAD) > 1e-10;
    }
  }
};

/** 判断两条命令之间是否无显式 move（即同属一个子路径） */
const areInSameSubPath = (
  commands: ReadonlyArray<PathCommand>,
  firstCommandIndex: number,
  lastCommandIndex: number,
): boolean => {
  for (let index = firstCommandIndex + 1; index < lastCommandIndex; index++) {
    if (commands[index].kind === 'move') return false;
  }
  return true;
};

/** 从端点按需向内推进，查找与目标距离等于箭头接合长度的第一个位置 */
const findContact = (
  endpoint: DrawableSegment,
  nextSegment: () => DrawableSegment | undefined,
  start: boolean,
  distance: number,
): EndpointContact => {
  const parameter = start ? 0 : 1;
  const origin = sampleCurveSegment(endpoint.segment, parameter);
  const outward: IRPosition = start ? [-origin.tangent[0], -origin.tangent[1]] : origin.tangent;
  let best: EndpointContact = { segment: endpoint, parameter, position: origin.point, direction: outward, scale: 1 };
  if (distance <= 0) {
    return { ...best, position: [origin.point[0] - outward[0] * distance, origin.point[1] - outward[1] * distance] };
  }
  best.scale = 0;
  let farthest = 0;
  for (let current: DrawableSegment | undefined = endpoint; current !== undefined; current = nextSegment()) {
    const segment = current.segment;
    let inside = start ? 0 : 1;
    // ⚡直线到固定端点的距离是凸函数；首、末采样都在接触圆内时中间不会出界，
    // 最远点也在这两个采样端点之一。曲线仍逐点寻找首次出界区间
    const linear = segment.kind === 'line';
    for (let step = 1; step <= 128; step += linear ? 127 : 1) {
      const outside = start ? step / 128 : 1 - step / 128;
      const sample = curve.sampleAt(segment, outside);
      const separation = point.distance(sample.point, origin.point);
      if (separation > farthest) {
        farthest = separation;
        best = {
          segment: current,
          parameter: outside,
          position: sample.point,
          direction: vector2.sub(origin.point, sample.point),
          scale: Math.min(1, separation / distance),
        };
      }
      if (separation >= distance) {
        let high = outside;
        let low = inside;
        // 直线跨过最多 127 个采样格，增加 7 次二分以保持原参数精度
        const iterations = linear && step > 1 ? 55 : 48;
        for (let iteration = 0; iteration < iterations; iteration++) {
          const middle = (low + high) / 2;
          if (point.distance(curve.sampleAt(segment, middle).point, origin.point) < distance) low = middle;
          else high = middle;
        }
        const cut = (low + high) / 2;
        const position = curve.sampleAt(segment, cut).point;
        return { segment: current, parameter: cut, position, direction: vector2.sub(origin.point, position), scale: 1 };
      }
      inside = outside;
    }
  }
  return best;
};

/** 在 marker 局部坐标中补偿宿主切线，使箭头连接原曲线断点与目标 */
export const placeEndpointArrow = (
  spec: CompiledArrowEnd | undefined,
  placement: PathEndpointPlacement | null | undefined,
): CompiledArrowEnd | undefined => {
  if (spec === undefined || placement === null || (placement !== undefined && placement.scale <= 1e-10))
    return undefined;
  if (placement === undefined) return spec;
  const { angle, scale } = placement;
  const width = spec.markerWidth * scale;
  const height = spec.markerHeight * scale;
  if (Math.abs(angle) < 1e-10 || width <= 0 || height <= 0 || spec.baseSize <= 0)
    return { ...spec, markerWidth: width, markerHeight: height };
  // S^-1 R S 抵消 marker 的非等比宽高，旋转中心固定在线接触点
  const sx = width / spec.baseSize;
  const sy = height / spec.baseSize;
  return {
    ...spec,
    markerWidth: width,
    markerHeight: height,
    marker: [
      {
        type: 'group',
        transforms: [
          { kind: 'translate', x: spec.refX, y: spec.baseSize / 2 },
          { kind: 'scale', x: 1 / sx, y: 1 / sy },
          { kind: 'rotate', degrees: angle * RAD_TO_DEG },
          { kind: 'scale', x: sx, y: sy },
          { kind: 'translate', x: -spec.refX, y: -spec.baseSize / 2 },
        ],
        children: spec.marker,
      },
    ],
  };
};

/** 保形截取首尾接合段路径并将 marker 朝向对齐到接合点与目标之间，返回新命令数组与首尾接触补偿 */
export const shortenEndpointContacts = (
  commands: ReadonlyArray<PathCommand>,
  context: EndpointContactShortenContext,
): ShortenedEndpointResult => {
  const { round, strokeWidth, shrinkStart, shrinkEnd, roundCommands = false } = context;
  const fallbackCommands = (): Array<PathCommand> =>
    roundCommands ? commands.map(command => roundPathCommand(command, round)) : [...commands];
  if (shrinkStart === 0 && shrinkEnd === 0) {
    return { commands: fallbackCommands(), contacts: {} };
  }

  // ⚡仅对端点附近实际检查到的命令缓存舍入结果，中段命令在输出时一次舍入
  const roundedCache = roundCommands ? new Map<number, PathCommand>() : undefined;
  const commandAt = (index: number): PathCommand => {
    if (roundedCache === undefined) return commands[index];
    let cached = roundedCache.get(index);
    if (cached === undefined) {
      cached = roundPathCommand(commands[index], round);
      roundedCache.set(index, cached);
    }
    return cached;
  };
  const emitCommandAt = (index: number): PathCommand =>
    roundedCache === undefined
      ? commands[index]
      : (roundedCache.get(index) ?? roundPathCommand(commands[index], round));

  const buildDrawable = (commandIndex: number, from: IRPosition, subPathStart: IRPosition): DrawableSegment | null => {
    const command = commandAt(commandIndex);
    if (command.kind === 'move') return null;
    if (command.kind === 'close') {
      if (from[0] === subPathStart[0] && from[1] === subPathStart[1]) return null;
      return {
        command,
        commandIndex,
        from,
        to: subPathStart,
        segment: { kind: 'line', from, to: subPathStart },
      };
    }
    if (command.kind === 'arc' || command.kind === 'ellipseArc') {
      const segment = curveSegmentOfCommand({ command, from, to: from });
      return {
        command,
        commandIndex,
        from: curve.sampleAt(segment, 0).point,
        to: curve.sampleAt(segment, 1).point,
        segment,
      };
    }
    const to = command.to;
    return { command, commandIndex, from, to, segment: curveSegmentOfCommand({ command, from, to }) };
  };

  // 1. 正向懒查找首个可绘制段，并保持首个可绘制子路径的续扫游标
  let first: DrawableSegment | undefined;
  let firstSubPathStart: IRPosition | undefined;
  let forwardCursor: IRPosition | undefined;
  let forwardIndex = 0;
  for (; forwardIndex < commands.length; forwardIndex++) {
    const command = commandAt(forwardIndex);
    if (command.kind === 'move') {
      forwardCursor = command.to;
      firstSubPathStart = command.to;
      continue;
    }
    if (forwardCursor === undefined || firstSubPathStart === undefined) continue;
    const drawable = buildDrawable(forwardIndex, forwardCursor, firstSubPathStart);
    forwardCursor = command.kind === 'close' ? firstSubPathStart : (drawable?.to ?? forwardCursor);
    if (drawable !== null) {
      first = drawable;
      forwardIndex += 1;
      break;
    }
  }
  if (first === undefined || firstSubPathStart === undefined) {
    return { commands: fallbackCommands(), contacts: { start: null, end: null } };
  }

  let activeForwardCursor: IRPosition = first.to;
  const nextStartSegment = (): DrawableSegment | undefined => {
    while (forwardIndex < commands.length) {
      const command = commandAt(forwardIndex);
      if (command.kind === 'move') {
        forwardIndex = commands.length;
        return undefined;
      }
      const drawable = buildDrawable(forwardIndex, activeForwardCursor, firstSubPathStart);
      activeForwardCursor = command.kind === 'close' ? firstSubPathStart : (drawable?.to ?? activeForwardCursor);
      forwardIndex += 1;
      if (drawable !== null) return drawable;
    }
    return undefined;
  };

  // 2. 反向懒查找最后一个可绘制段，仅遇到 close 时才向前定位该子路径起点
  let lastSubPathStart: IRPosition | undefined;
  const resolveSubPathStart = (beforeIndex: number): IRPosition => {
    if (lastSubPathStart !== undefined) return lastSubPathStart;
    for (let index = beforeIndex; index >= 0; index--) {
      const command = commandAt(index);
      if (command.kind === 'move') {
        lastSubPathStart = command.to;
        return command.to;
      }
    }
    lastSubPathStart = firstSubPathStart;
    return firstSubPathStart;
  };
  const fromPointBefore = (index: number): IRPosition => {
    const previous = commandAt(index - 1);
    if (previous.kind === 'close') return resolveSubPathStart(index - 1);
    return commandEndpoint(previous) ?? resolveSubPathStart(index - 1);
  };

  let last: DrawableSegment = first;
  let backwardIndex = commands.length - 1;
  for (; backwardIndex > first.commandIndex; backwardIndex--) {
    const command = commands[backwardIndex];
    if (command.kind === 'move') {
      lastSubPathStart = undefined;
      continue;
    }
    const from = fromPointBefore(backwardIndex);
    const subPathStart = command.kind === 'close' ? resolveSubPathStart(backwardIndex - 1) : from;
    const drawable = buildDrawable(backwardIndex, from, subPathStart);
    if (drawable !== null) {
      last = drawable;
      backwardIndex -= 1;
      break;
    }
  }
  if (last === first) backwardIndex = -1;

  const nextEndSegment = (): DrawableSegment | undefined => {
    while (backwardIndex >= first.commandIndex) {
      if (backwardIndex === first.commandIndex) {
        backwardIndex = -1;
        return first;
      }
      const command = commands[backwardIndex];
      if (command.kind === 'move') {
        backwardIndex = -1;
        return undefined;
      }
      const from = fromPointBefore(backwardIndex);
      const subPathStart = command.kind === 'close' ? resolveSubPathStart(backwardIndex - 1) : from;
      const drawable = buildDrawable(backwardIndex, from, subPathStart);
      backwardIndex -= 1;
      if (drawable !== null) return drawable;
    }
    return undefined;
  };

  // 3. 首尾均退化时才扫描中段确认整条路径是否全退化
  let hasNonDegenerate = isNonDegenerateDrawable(first) || isNonDegenerateDrawable(last);
  if (!hasNonDegenerate && last.commandIndex > first.commandIndex + 1) {
    let cursor = first.to;
    let subStart = firstSubPathStart;
    for (let index = first.commandIndex + 1; index < last.commandIndex; index++) {
      const command = commandAt(index);
      if (command.kind === 'move') {
        cursor = command.to;
        subStart = command.to;
        continue;
      }
      const drawable = buildDrawable(index, cursor, subStart);
      cursor = command.kind === 'close' ? subStart : (drawable?.to ?? cursor);
      if (drawable !== null && isNonDegenerateDrawable(drawable)) {
        hasNonDegenerate = true;
        break;
      }
    }
  }
  if (!hasNonDegenerate) return { commands: fallbackCommands(), contacts: { start: null, end: null } };

  let startDistance = shrinkStart * strokeWidth;
  let endDistance = shrinkEnd * strokeWidth;
  let startScale = 1;
  let endScale = 1;
  let sameSubPath: boolean | undefined;
  const isSameSubPath = (): boolean =>
    (sameSubPath ??= areInSameSubPath(commands, first.commandIndex, last.commandIndex));

  // 很短的双端路径先共同缩小箭头，为两端保留接合空间
  const span = point.distance(first.from, last.to);
  if (span > 1e-10 && startDistance > 0 && endDistance > 0 && startDistance + endDistance > span && isSameSubPath()) {
    startScale = endScale = span / (startDistance + endDistance);
    startDistance *= startScale;
    endDistance *= endScale;
  }

  const start = findContact(first, nextStartSegment, true, startDistance);
  const end = findContact(last, nextEndSegment, false, endDistance);
  start.scale *= startScale;
  end.scale *= endScale;

  const startCmdIndex = start.segment.commandIndex;
  const endCmdIndex = end.segment.commandIndex;
  if (startCmdIndex > endCmdIndex || (startCmdIndex === endCmdIndex && start.parameter > end.parameter)) {
    return { commands: fallbackCommands(), contacts: { start: null, end: null } };
  }

  const output: Array<PathCommand> = [];
  const startPosition = curve.sampleAt(start.segment.segment, start.parameter).point;
  output.push({ kind: 'move', to: roundPoint(startPosition, round) });

  if (startCmdIndex === endCmdIndex) {
    output.push(sliceCurveSegmentCommand(start.segment.segment, start.parameter, end.parameter, round));
  } else {
    const keepStartClose = start.segment.command.kind === 'close' && startDistance === 0;
    output.push(
      keepStartClose
        ? start.segment.command
        : sliceCurveSegmentCommand(start.segment.segment, start.parameter, 1, round),
    );

    let inFirstSubPath = true;
    let cursor = start.segment.to;
    for (let cmdIndex = startCmdIndex + 1; cmdIndex < endCmdIndex; cmdIndex++) {
      const command = emitCommandAt(cmdIndex);
      if (command.kind === 'move') {
        inFirstSubPath = false;
        output.push(command);
        continue;
      }
      if (command.kind === 'close') {
        // 首子路径起点已前移时，原非零闭合边改用显式直线回到旧起点，避免重新封住缺口
        if (
          inFirstSubPath &&
          startDistance !== 0 &&
          (cursor[0] !== firstSubPathStart[0] || cursor[1] !== firstSubPathStart[1])
        ) {
          output.push({ kind: 'line', to: roundPoint(firstSubPathStart, round) });
        } else {
          output.push(command);
        }
        if (inFirstSubPath) cursor = firstSubPathStart;
        continue;
      }
      output.push(command);
      if (inFirstSubPath && startDistance !== 0) cursor = commandEndpoint(command) ?? cursor;
    }

    const keepEndClose =
      end.segment.command.kind === 'close' && !(inFirstSubPath && startDistance !== 0) && endDistance === 0;
    output.push(
      keepEndClose ? end.segment.command : sliceCurveSegmentCommand(end.segment.segment, 0, end.parameter, round),
    );
  }

  if (endDistance === 0) {
    const suffixStart = last.commandIndex + 1;
    if (startDistance !== 0 && isSameSubPath()) {
      // 原起点已移动，紧随末段的零长度 close 不能再闭回新的起点
      let nextMove = -1;
      for (let cmdIndex = suffixStart; cmdIndex < commands.length; cmdIndex++) {
        if (commands[cmdIndex].kind === 'move') {
          nextMove = cmdIndex;
          break;
        }
      }
      if (nextMove >= 0) {
        for (let cmdIndex = nextMove; cmdIndex < commands.length; cmdIndex++) output.push(emitCommandAt(cmdIndex));
      }
    } else {
      for (let cmdIndex = suffixStart; cmdIndex < commands.length; cmdIndex++) output.push(emitCommandAt(cmdIndex));
    }
  }
  if (startDistance < 0) {
    const move = output[0];
    if (move.kind === 'move') {
      output.splice(0, 1, { kind: 'move', to: roundPoint(start.position, round) }, { kind: 'line', to: move.to });
    }
  }
  if (endDistance < 0) {
    output.push({ kind: 'line', to: roundPoint(end.position, round) });
  }
  const startPlacement = getPathArrowPlacement(output, 'start');
  const endPlacement = getPathArrowPlacement(output, 'end');
  if (!startPlacement || !endPlacement) return { commands: fallbackCommands(), contacts: { start: null, end: null } };
  return {
    commands: output,
    contacts: {
      start: {
        angle: Math.atan2(start.direction[1], start.direction[0]) - startPlacement.angle,
        scale: start.scale,
      },
      end: {
        angle: Math.atan2(end.direction[1], end.direction[0]) - endPlacement.angle,
        scale: end.scale,
      },
    },
  };
};
