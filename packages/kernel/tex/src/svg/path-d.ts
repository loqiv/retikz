import type { PathCommand } from '@retikz/core';
import type { AffineMatrix } from '@retikz/math';

import { RetikzTexError, RetikzTexErrorCode } from '../error';

/** 把一个点经矩阵变换 + 归一化函数（viewBox 平移 + 缩放）映射成最终用户坐标 */
export type PointMapper = (x: number, y: number) => [number, number];

/** MathJax SVG 字形解析实际支持的 Core 路径命令 */
export type SvgPathCommand = Extract<PathCommand, { kind: 'move' | 'line' | 'quad' | 'cubic' | 'close' }>;

const throwMalformedPathError = (message: string): never => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, message);
};

const throwUnsupportedPathError = (message: string): never => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgUnsupported, message);
};

const tokenizePathData = (source: string): Array<string> => {
  const tokens: Array<string> = [];
  const tokenPattern = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(source)) !== null) {
    if (match.index > cursor) {
      const separator = source.slice(cursor, match.index);
      if (!/^[\s,]*$/.test(separator)) throwMalformedPathError(`Malformed path d near: ${separator.trim()}`);
    }
    tokens.push(match[0]);
    cursor = tokenPattern.lastIndex;
  }

  if (cursor < source.length) {
    const trailing = source.slice(cursor);
    if (!/^\s*$/.test(trailing)) throwMalformedPathError(`Malformed path d near: ${trailing.trim()}`);
  }

  return tokens;
};

/** 将 SVG `d` 字符串解析为绝对坐标路径命令数组（支持 `M/m`、`L/l`、`H/h`、`V/v`、`C/c`、`S/s`、`Q/q`、`T/t`、`Z/z` 及平滑控制点反射）；不支持椭圆弧 `A/a`，遇非法或不支持命令时抛出 `RetikzTexError` */
export const parsePathD = (d: string): Array<SvgPathCommand> => {
  const tokens = tokenizePathData(d);
  const commands: Array<SvgPathCommand> = [];
  let tokenIndex = 0;
  let currentCommand = '';
  let currentX = 0;
  let currentY = 0;
  let startX = 0;
  let startY = 0;
  let lastControlX = 0;
  let lastControlY = 0;
  let lastCommand = '';

  const ensureFinite = (value: number): number => {
    if (!Number.isFinite(value)) throwMalformedPathError(`Non-finite derived coordinate in path d: ${String(value)}`);
    return value;
  };

  const finitePoint = (x: number, y: number): [number, number] => [ensureFinite(x), ensureFinite(y)];

  const readNumber = (): number => {
    const token = tokens[tokenIndex++];
    const numberValue = Number(token);
    if (!Number.isFinite(numberValue)) throwMalformedPathError(`Invalid number in path d: ${String(token)}`);

    return numberValue;
  };

  while (tokenIndex < tokens.length) {
    const token = tokens[tokenIndex];
    const firstCode = token.charCodeAt(0);
    if ((firstCode >= 65 && firstCode <= 90) || (firstCode >= 97 && firstCode <= 122)) {
      currentCommand = token;
      tokenIndex++;
    } else if (currentCommand === '') {
      throwMalformedPathError('Path d starts with a number');
    }

    const activeCommand = currentCommand;
    const commandCode = activeCommand.charCodeAt(0);
    const isRelative = commandCode >= 97 && commandCode <= 122;
    const upperCommand = isRelative ? String.fromCharCode(commandCode - 32) : activeCommand;

    switch (upperCommand) {
      case 'M': {
        let x = readNumber();
        let y = readNumber();
        if (isRelative) {
          x = ensureFinite(x + currentX);
          y = ensureFinite(y + currentY);
        }

        currentX = x;
        currentY = y;
        startX = x;
        startY = y;
        commands.push({ kind: 'move', to: finitePoint(x, y) });
        currentCommand = isRelative ? 'l' : 'L'; // 后续坐标对作为 line
        break;
      }
      case 'L': {
        let x = readNumber();
        let y = readNumber();
        if (isRelative) {
          x = ensureFinite(x + currentX);
          y = ensureFinite(y + currentY);
        }

        currentX = x;
        currentY = y;
        commands.push({ kind: 'line', to: finitePoint(x, y) });
        break;
      }
      case 'H': {
        let x = readNumber();
        if (isRelative) x = ensureFinite(x + currentX);
        currentX = x;
        commands.push({ kind: 'line', to: finitePoint(x, currentY) });
        break;
      }
      case 'V': {
        let y = readNumber();
        if (isRelative) y = ensureFinite(y + currentY);
        currentY = y;
        commands.push({ kind: 'line', to: finitePoint(currentX, y) });
        break;
      }
      case 'C': {
        let x1 = readNumber();
        let y1 = readNumber();
        let x2 = readNumber();
        let y2 = readNumber();
        let x = readNumber();
        let y = readNumber();
        if (isRelative) {
          x1 = ensureFinite(x1 + currentX);
          y1 = ensureFinite(y1 + currentY);
          x2 = ensureFinite(x2 + currentX);
          y2 = ensureFinite(y2 + currentY);
          x = ensureFinite(x + currentX);
          y = ensureFinite(y + currentY);
        }

        commands.push({
          kind: 'cubic',
          control1: finitePoint(x1, y1),
          control2: finitePoint(x2, y2),
          to: finitePoint(x, y),
        });
        lastControlX = x2;
        lastControlY = y2;
        currentX = x;
        currentY = y;
        break;
      }
      case 'S': {
        const shouldReflectControl = lastCommand.toUpperCase() === 'C' || lastCommand.toUpperCase() === 'S';
        const x1 = shouldReflectControl ? ensureFinite(2 * currentX - lastControlX) : currentX;
        const y1 = shouldReflectControl ? ensureFinite(2 * currentY - lastControlY) : currentY;
        let x2 = readNumber();
        let y2 = readNumber();
        let x = readNumber();
        let y = readNumber();
        if (isRelative) {
          x2 = ensureFinite(x2 + currentX);
          y2 = ensureFinite(y2 + currentY);
          x = ensureFinite(x + currentX);
          y = ensureFinite(y + currentY);
        }

        commands.push({
          kind: 'cubic',
          control1: finitePoint(x1, y1),
          control2: finitePoint(x2, y2),
          to: finitePoint(x, y),
        });
        lastControlX = x2;
        lastControlY = y2;
        currentX = x;
        currentY = y;
        break;
      }
      case 'Q': {
        let x1 = readNumber();
        let y1 = readNumber();
        let x = readNumber();
        let y = readNumber();
        if (isRelative) {
          x1 = ensureFinite(x1 + currentX);
          y1 = ensureFinite(y1 + currentY);
          x = ensureFinite(x + currentX);
          y = ensureFinite(y + currentY);
        }

        commands.push({ kind: 'quad', control: finitePoint(x1, y1), to: finitePoint(x, y) });
        lastControlX = x1;
        lastControlY = y1;
        currentX = x;
        currentY = y;
        break;
      }
      case 'T': {
        const shouldReflectControl = lastCommand.toUpperCase() === 'Q' || lastCommand.toUpperCase() === 'T';
        const x1 = shouldReflectControl ? ensureFinite(2 * currentX - lastControlX) : currentX;
        const y1 = shouldReflectControl ? ensureFinite(2 * currentY - lastControlY) : currentY;
        let x = readNumber();
        let y = readNumber();
        if (isRelative) {
          x = ensureFinite(x + currentX);
          y = ensureFinite(y + currentY);
        }

        commands.push({ kind: 'quad', control: finitePoint(x1, y1), to: finitePoint(x, y) });
        lastControlX = x1;
        lastControlY = y1;
        currentX = x;
        currentY = y;
        break;
      }
      case 'Z': {
        commands.push({ kind: 'close' });
        currentX = startX;
        currentY = startY;
        currentCommand = '';
        break;
      }
      default:
        throwUnsupportedPathError(`Unsupported path command: ${activeCommand}`);
    }

    lastCommand = activeCommand;
  }

  return commands;
};

/** 把命令里所有坐标点经 mapper 映射（矩阵变换 + viewBox 归一），返回新命令数组 */
export const transformSvgPathCommands = (
  commands: ReadonlyArray<SvgPathCommand>,
  matrix: AffineMatrix,
  pointMapper: PointMapper,
): Array<SvgPathCommand> => {
  const [m0, m1, m2, m3, m4, m5] = matrix;
  const mapPoint = (x: number, y: number): [number, number] => {
    const tx = m0 * x + m2 * y + m4;
    const ty = m1 * x + m3 * y + m5;
    if (!Number.isFinite(tx) || !Number.isFinite(ty))
      throwMalformedPathError('SVG path transform produced non-finite coordinates');
    const [mappedX, mappedY] = pointMapper(tx, ty);
    if (!Number.isFinite(mappedX) || !Number.isFinite(mappedY))
      throwMalformedPathError('SVG point mapping produced non-finite coordinates');
    return [mappedX, mappedY];
  };

  return commands.map(command => {
    switch (command.kind) {
      case 'move':
        return { kind: 'move', to: mapPoint(command.to[0], command.to[1]) };
      case 'line':
        return { kind: 'line', to: mapPoint(command.to[0], command.to[1]) };
      case 'quad':
        return {
          kind: 'quad',
          control: mapPoint(command.control[0], command.control[1]),
          to: mapPoint(command.to[0], command.to[1]),
        };
      case 'cubic':
        return {
          kind: 'cubic',
          control1: mapPoint(command.control1[0], command.control1[1]),
          control2: mapPoint(command.control2[0], command.control2[1]),
          to: mapPoint(command.to[0], command.to[1]),
        };
      case 'close':
        return { kind: 'close' };
    }
  });
};
