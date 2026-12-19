import { pointAtArcAngle, pointAtEllipseArcAngle } from '@retikz/math';
import type { LineCurveSegment, ContourCommand } from '@retikz/math';

import type { PathCommand } from '../../../../contract';
import { contourCommands, filletContour } from '../../../../shared/geometry';

/** 单条 emit 命令的来源 step kind（用于判定接缝两侧是否均为 line step） */
type CommandProvenance = string;

/** 圆角命令区间与原始绘制段参数区间的对应关系 */
export type StrokeCornerSpan = {
  /** 原始命令下标 */
  sourceCommandIndex: number;
  /** 原始段参数范围 */
  sourceRange: readonly [number, number];
  /** 输出命令参数范围 */
  commandRange: readonly [number, number];
};

/** 将 `ContourCommand` 转为 `PathCommand`，坐标与半径统一走 Scene 精度舍入以保证超大半径夹紧一致 */
const contourToPathCommand = (c: ContourCommand, round: (n: number) => number): PathCommand => {
  switch (c.kind) {
    case 'move':
      return { kind: 'move', to: [round(c.to[0]), round(c.to[1])] };
    case 'line':
      return { kind: 'line', to: [round(c.to[0]), round(c.to[1])] };
    case 'close':
      return { kind: 'close' };
  }

  const arc: PathCommand = {
    kind: 'arc',
    center: [round(c.center[0]), round(c.center[1])],
    radius: round(c.radius),
    startAngle: c.startAngleDeg,
    endAngle: c.endAngleDeg,
  };
  if (c.counterClockwise !== undefined) arc.counterClockwise = c.counterClockwise;

  return arc;
};

/** 取上一条命令的真实终点坐标 */
const endpointOf = (
  c: PathCommand | undefined,
  subPathStart: [number, number] | undefined,
): [number, number] | undefined => {
  if (!c) return undefined;
  switch (c.kind) {
    case 'move':
    case 'line':
    case 'quad':
    case 'cubic':
      return c.to;
    case 'arc':
      return pointAtArcAngle(c.center, c.radius, c.endAngle);
    case 'ellipseArc':
      return pointAtEllipseArcAngle({
        center: c.center,
        radiusX: c.radiusX,
        radiusY: c.radiusY,
        angleDeg: c.endAngle,
      });
    case 'close':
      return subPathStart;
  }
};

/** 两点近似相等（坐标已 round，容差取小常量） */
const isSamePoint = (a: [number, number], b: [number, number]): boolean =>
  Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** 连续 line-step 折线段描述：含起始端点 `start`、各段终点 `lineEnds` 与在 `commands` 中的下标区间 `[cmdStart, cmdEnd)` */
type LineRun = {
  start: [number, number];
  lineEnds: Array<[number, number]>;
  cmdStart: number;
  cmdEnd: number;
};

/** line-step 圆角改写输入 */
type InputRoundedCorners = {
  /** 需要应用圆角的路径命令序列 */
  commands: Array<PathCommand>;
  /** 与命令对应的生成来源，用于识别可圆角连接 */
  provenance: Array<CommandProvenance>;
  /** 每条命令对应的原始步骤索引 */
  sourceStepIndexes: Array<number>;
  /** 连接处的圆角半径 */
  radius: number;
  /** 统一新增几何数值精度的函数 */
  round: (n: number) => number;
};

/** 圆角改写后的 command 与其 source step 映射 */
type RoundedCommandsResult = {
  /** 与输出命令对齐的参数映射 */
  spans: Array<Array<StrokeCornerSpan>>;
  /** 应用圆角后的路径命令序列 */
  commands: Array<PathCommand>;
  /** 与输出命令逐项对应的原始步骤索引 */
  sourceStepIndexes: Array<number>;
};

/** 单段圆角折线的输入命令、来源索引与原始直线段 */
type RoundedRunCommands = {
  /** 倒角后的路径命令序列 */
  rounded: ReadonlyArray<PathCommand>;
  /** 与原始直线段逐项对应的 source step 索引 */
  lineStepIndexes: ReadonlyArray<number>;
  /** 与原始直线段逐项对应的源命令索引 */
  sourceCommandIndexes: ReadonlyArray<number>;
  /** 参与倒角的原始直线段 */
  segments: ReadonlyArray<LineCurveSegment>;
  /** 闭合多边形替换原 move 时继承的步序索引 */
  moveStepIndex?: number;
};

const appendRoundedCommands = (target: RoundedCommandsResult, source: RoundedRunCommands): void => {
  const { commands: output, sourceStepIndexes: outputStepIndexes, spans: outputSpans } = target;
  const { rounded, lineStepIndexes, sourceCommandIndexes, segments, moveStepIndex } = source;
  let lineIndex = -1;
  let cursor: [number, number] = segments[0].from;
  const parameter = (index: number, point: [number, number]): number => {
    const segment = segments[index];
    const dx = segment.to[0] - segment.from[0];
    const dy = segment.to[1] - segment.from[1];
    const squareLength = dx * dx + dy * dy;
    return squareLength === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((point[0] - segment.from[0]) * dx + (point[1] - segment.from[1]) * dy) / squareLength),
        );
  };
  const lineCommands = rounded.filter(command => command.kind === 'line');

  for (const command of rounded) {
    if (command.kind === 'move') {
      output.push(command);
      outputStepIndexes.push(moveStepIndex ?? lineStepIndexes[0]);
      outputSpans.push([]);
      cursor = command.to;
      continue;
    }

    if (command.kind === 'line') lineIndex += 1;
    const sourceIndex = lineStepIndexes[Math.max(0, lineIndex)];
    output.push(command);
    outputStepIndexes.push(sourceIndex);
    switch (command.kind) {
      case 'line':
        outputSpans.push([
          {
            sourceCommandIndex: sourceCommandIndexes[lineIndex],
            sourceRange: [parameter(lineIndex, cursor), parameter(lineIndex, command.to)],
            commandRange: [0, 1],
          },
        ]);
        cursor = command.to;
        break;
      case 'arc': {
        const nextIndex = (lineIndex + 1) % segments.length;
        const end = pointAtArcAngle(command.center, command.radius, command.endAngle);
        outputSpans.push([
          {
            sourceCommandIndex: sourceCommandIndexes[lineIndex],
            sourceRange: [parameter(lineIndex, lineCommands[lineIndex].to), 1],
            commandRange: [0, 0.5],
          },
          {
            sourceCommandIndex: sourceCommandIndexes[nextIndex],
            sourceRange: [0, parameter(nextIndex, end)],
            commandRange: [0.5, 1],
          },
        ]);
        cursor = end;
        break;
      }
      default:
        outputSpans.push([]);
        break;
    }
  }
};

/** 把 LineRun 的折线顶点转成开放 contour 段序列 */
const runSegments = (run: LineRun): Array<LineCurveSegment> => {
  const segs: Array<LineCurveSegment> = [];
  let from = run.start;

  for (const to of run.lineEnds) {
    segs.push({ kind: 'line', from, to });
    from = to;
  }

  return segs;
};

/** 对路径命令中至少包含 2 段的连续直线接缝施加几何圆角，无合格连续段时原样返回；`radius <= 0` 由调用方提前短路 */
export const applyRoundedCorners = ({
  commands,
  provenance,
  sourceStepIndexes,
  radius,
  round,
}: InputRoundedCorners): RoundedCommandsResult => {
  // 收集连续直线命令段；move 或非直线命令会打断连续段
  const out: Array<PathCommand> = [];
  const outStepIndexes: Array<number> = [];
  const spans: Array<Array<StrokeCornerSpan>> = [];
  const target: RoundedCommandsResult = { commands: out, sourceStepIndexes: outStepIndexes, spans };
  const originalSpan = (index: number): Array<StrokeCornerSpan> => [
    { sourceCommandIndex: index, sourceRange: [0, 1], commandRange: [0, 1] },
  ];
  let subPathStart: [number, number] | undefined;
  let i = 0;

  while (i < commands.length) {
    const cmd = commands[i];
    const isLineStep = cmd.kind === 'line' && (provenance[i] === 'line' || provenance[i] === 'axis-line');
    if (!isLineStep) {
      if (cmd.kind === 'move') subPathStart = cmd.to;
      out.push(cmd);
      outStepIndexes.push(sourceStepIndexes[i] ?? -1);
      spans.push(originalSpan(i));
      i++;
      continue;
    }

    // 连续直线段的起点取上一条命令的真实终点
    const prev = out[out.length - 1];
    const start = endpointOf(prev, subPathStart);
    if (!start) {
      out.push(cmd);
      outStepIndexes.push(sourceStepIndexes[i] ?? -1);
      spans.push(originalSpan(i));
      i++;
      continue;
    }

    // 收集连续直线步骤命令
    const lineEnds: Array<[number, number]> = [];
    const cmdStart = i;

    while (
      i < commands.length &&
      commands[i].kind === 'line' &&
      (provenance[i] === 'line' || provenance[i] === 'axis-line')
    ) {
      const c = commands[i] as { kind: 'line'; to: [number, number] };
      lineEnds.push(c.to);
      i++;
    }

    const cmdEnd = i;
    const run: LineRun = { start, lineEnds, cmdStart, cmdEnd };

    // 连续直线段后紧跟 cycle 闭合且起点来自前一条 move 时，按闭合轮廓处理
    const closeIdx = i;
    const closedByCycle =
      closeIdx < commands.length &&
      commands[closeIdx].kind === 'close' &&
      provenance[closeIdx] === 'cycle' &&
      lineEnds.length >= 2 &&
      prev.kind === 'move';

    if (closedByCycle) {
      // 若末段已显式回到起点则直接作为环绕边，否则补一条回起点的闭合边，确保首尾接缝均能倒角
      const lastEnd = lineEnds[lineEnds.length - 1];
      const segs = runSegments(run);
      if (!isSamePoint(lastEnd, start)) segs.push({ kind: 'line', from: lastEnd, to: start });

      // 至少 3 条边才构成可倒角的闭合多边形；退化折返落入开放分支处理
      if (segs.length >= 3) {
        const fillets = filletContour(segs, radius, true);
        const rounded = contourCommands(segs, radius, fillets, true);

        // 闭合 contourCommands 自带 move 与 close，替换原 move、直线段及该 close
        out.pop();
        const moveStepIndex = outStepIndexes.pop();
        spans.pop();
        const indexes = Array.from({ length: segs.length }, (_, index) => cmdStart + index);
        appendRoundedCommands(target, {
          rounded: rounded.map(command => contourToPathCommand(command, round)),
          lineStepIndexes: indexes.map(index => sourceStepIndexes[index]),
          sourceCommandIndexes: indexes,
          segments: segs,
          moveStepIndex,
        });
        i = closeIdx + 1;
        // 闭合圆角轮廓的 move 起点可能已沿首边移动；若紧随非 move 续绘命令，需显式恢复原闭合笔位
        if (i < commands.length && commands[i].kind !== 'move') {
          const roundedStart = [round(start[0]), round(start[1])] as [number, number];
          out.push({ kind: 'move', to: roundedStart });
          outStepIndexes.push(sourceStepIndexes[closeIdx] ?? -1);
          spans.push([]);
          subPathStart = roundedStart;
        }
        continue;
      }
    }

    if (run.lineEnds.length >= 2) {
      // 开放折线段只倒内部接缝，不环绕且无 close；起点已有 move，丢弃 contourCommands 重复生成的 move
      const segs = runSegments(run);
      const fillets = filletContour(segs, radius, false);
      const rounded = contourCommands(segs, radius, fillets, false);
      appendRoundedCommands(target, {
        rounded: rounded
          .filter(command => command.kind !== 'move')
          .map(command => contourToPathCommand(command, round)),
        lineStepIndexes: sourceStepIndexes.slice(cmdStart, cmdEnd),
        sourceCommandIndexes: Array.from({ length: segs.length }, (_, index) => cmdStart + index),
        segments: segs,
      });
      continue;
    }

    // 单段 line（无内拐角）：原样
    for (let k = cmdStart; k < cmdEnd; k++) {
      out.push(commands[k]);
      outStepIndexes.push(sourceStepIndexes[k] ?? -1);
      spans.push(originalSpan(k));
    }
  }

  return { commands: out, sourceStepIndexes: outStepIndexes, spans };
};
