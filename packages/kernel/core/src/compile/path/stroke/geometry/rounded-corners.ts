import { pointAtArcAngle } from '@retikz/math';
import type { ContourCommand, LineCurveSegment, NumericRange, Position } from '@retikz/math';

import type { PathCommand } from '../../../../contract';
import { commandEndpoint } from '../../../../contract';
import { contourCommands, filletContour } from '../../../../shared/geometry';

/** 单条 emit 命令的来源 step kind（用于判定接缝两侧是否均为 line step） */
type CommandProvenance = string;

/** 圆角命令区间与原始绘制段参数区间的对应关系 */
export type StrokeCornerSpan = {
  /** 原始命令下标 */
  sourceCommandIndex: number;
  /** 原始段参数范围 */
  sourceRange: NumericRange;
  /** 输出命令参数范围 */
  commandRange: NumericRange;
};

/** 将 `ContourCommand` 转为 `PathCommand`，坐标与半径统一走 Scene 精度舍入以保证超大半径夹紧一致 */
const contourToPathCommand = (command: ContourCommand, round: (value: number) => number): PathCommand => {
  switch (command.kind) {
    case 'move':
      return { kind: 'move', to: [round(command.to[0]), round(command.to[1])] };
    case 'line':
      return { kind: 'line', to: [round(command.to[0]), round(command.to[1])] };
    case 'close':
      return { kind: 'close' };
  }

  const arc: PathCommand = {
    kind: 'arc',
    center: [round(command.center[0]), round(command.center[1])],
    radius: round(command.radius),
    startAngle: command.startAngleDeg,
    endAngle: command.endAngleDeg,
  };
  if (command.counterClockwise !== undefined) arc.counterClockwise = command.counterClockwise;

  return arc;
};

/** 取上一条命令的真实终点坐标 */
const endpointOf = (command: PathCommand | undefined, subPathStart: Position | undefined): Position | undefined => {
  if (!command) return undefined;
  return command.kind === 'close' ? subPathStart : (commandEndpoint(command) ?? undefined);
};

/** 连续 line-step 折线段描述：含起始端点 `start` 与各段终点 `lineEnds` */
type LineRun = {
  start: Position;
  lineEnds: Array<Position>;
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
  let cursor: Position = segments[0].from;
  const parameter = (index: number, point: Position): number => {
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
  const segments: Array<LineCurveSegment> = [];
  let from = run.start;

  for (const to of run.lineEnds) {
    segments.push({ kind: 'line', from, to });
    from = to;
  }

  return segments;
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
  let subPathStart: Position | undefined;
  let index = 0;

  while (index < commands.length) {
    const command = commands[index];
    const isLineStep = command.kind === 'line' && (provenance[index] === 'line' || provenance[index] === 'axis-line');
    if (!isLineStep) {
      if (command.kind === 'move') subPathStart = command.to;
      out.push(command);
      outStepIndexes.push(sourceStepIndexes[index] ?? -1);
      spans.push(originalSpan(index));
      index++;
      continue;
    }

    // 连续直线段的起点取上一条命令的真实终点
    const previous = out[out.length - 1];
    const start = endpointOf(previous, subPathStart);
    if (!start) {
      out.push(command);
      outStepIndexes.push(sourceStepIndexes[index] ?? -1);
      spans.push(originalSpan(index));
      index++;
      continue;
    }

    // 收集连续直线步骤命令
    const lineEnds: Array<Position> = [];
    const commandStart = index;

    while (
      index < commands.length &&
      commands[index].kind === 'line' &&
      (provenance[index] === 'line' || provenance[index] === 'axis-line')
    ) {
      const lineCommand = commands[index] as { kind: 'line'; to: Position };
      lineEnds.push(lineCommand.to);
      index++;
    }

    const commandEnd = index;
    const run: LineRun = { start, lineEnds };

    // 连续直线段后紧跟 cycle 闭合且起点来自前一条 move 时，按闭合轮廓处理
    const closeIndex = index;
    const closedByCycle =
      closeIndex < commands.length &&
      commands[closeIndex].kind === 'close' &&
      provenance[closeIndex] === 'cycle' &&
      lineEnds.length >= 2 &&
      previous.kind === 'move';

    if (closedByCycle) {
      // 若末段已显式回到起点则直接作为环绕边，否则补一条回起点的闭合边，确保首尾接缝均能倒角
      const lastEnd = lineEnds[lineEnds.length - 1];
      const segments = runSegments(run);
      if (!(Math.abs(lastEnd[0] - start[0]) < 1e-6 && Math.abs(lastEnd[1] - start[1]) < 1e-6)) {
        segments.push({ kind: 'line', from: lastEnd, to: start });
      }

      // 至少 3 条边才构成可倒角的闭合多边形；退化折返落入开放分支处理
      if (segments.length >= 3) {
        const fillets = filletContour(segments, radius, true);
        const rounded = contourCommands(segments, radius, fillets, true);

        // 闭合 contourCommands 自带 move 与 close，替换原 move、直线段及该 close
        out.pop();
        const moveStepIndex = outStepIndexes.pop();
        spans.pop();
        const indexes = Array.from({ length: segments.length }, (_, offset) => commandStart + offset);
        appendRoundedCommands(target, {
          rounded: rounded.map(item => contourToPathCommand(item, round)),
          lineStepIndexes: indexes.map(itemIndex => sourceStepIndexes[itemIndex]),
          sourceCommandIndexes: indexes,
          segments,
          moveStepIndex,
        });
        index = closeIndex + 1;
        // 闭合圆角轮廓的 move 起点可能已沿首边移动；若紧随非 move 续绘命令，需显式恢复原闭合笔位
        if (index < commands.length && commands[index].kind !== 'move') {
          const roundedStart: Position = [round(start[0]), round(start[1])];
          out.push({ kind: 'move', to: roundedStart });
          outStepIndexes.push(sourceStepIndexes[closeIndex] ?? -1);
          spans.push([]);
          subPathStart = roundedStart;
        }
        continue;
      }
    }

    if (run.lineEnds.length >= 2) {
      // 开放折线段只倒内部接缝，不环绕且无 close；起点已有 move，丢弃 contourCommands 重复生成的 move
      const segments = runSegments(run);
      const fillets = filletContour(segments, radius, false);
      const rounded = contourCommands(segments, radius, fillets, false);
      appendRoundedCommands(target, {
        rounded: rounded.filter(item => item.kind !== 'move').map(item => contourToPathCommand(item, round)),
        lineStepIndexes: sourceStepIndexes.slice(commandStart, commandEnd),
        sourceCommandIndexes: Array.from({ length: segments.length }, (_, offset) => commandStart + offset),
        segments,
      });
      continue;
    }

    // 单段 line（无内拐角）：原样
    for (let cursor = commandStart; cursor < commandEnd; cursor++) {
      out.push(commands[cursor]);
      outStepIndexes.push(sourceStepIndexes[cursor] ?? -1);
      spans.push(originalSpan(cursor));
    }
  }

  return { commands: out, sourceStepIndexes: outStepIndexes, spans };
};
