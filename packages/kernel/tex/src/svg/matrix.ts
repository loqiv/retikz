import type { AffineMatrix } from '@retikz/math';
import { AFFINE_IDENTITY, multiplyAffine } from '@retikz/math';

import { RetikzTexError, RetikzTexErrorCode } from '../error';

const throwMalformedTransformError: (message: string) => never = message => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, message);
};

const throwUnsupportedTransformError: (message: string) => never = message => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgUnsupported, message);
};

/**
 * 解析 SVG `transform` 属性值为单一二维仿射矩阵（支持 `translate`、`scale`、`matrix`，按出现顺序累积）
 * @description 空值返回单位矩阵；遇到不支持的函数或格式错误时抛出 `RetikzTexError`，由上层转换为诊断结果
 */
export const parseSvgTransform = (value: string | undefined): AffineMatrix => {
  const source = value?.trim();
  if (!source) return AFFINE_IDENTITY;

  let matrix: AffineMatrix = AFFINE_IDENTITY;
  let hasMatrix = false;
  const transformPattern = /([a-zA-Z][\w-]*)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  let cursor = 0;

  while ((match = transformPattern.exec(source)) !== null) {
    if (match.index > cursor && source.slice(cursor, match.index).trim().length > 0) {
      throwMalformedTransformError(`Malformed SVG transform syntax: ${source}`);
    }

    const functionName = match[1];
    const parts = match[2].split(/[\s,]+/);
    const transformArguments: Array<number> = [];
    for (const part of parts) {
      if (part.length === 0) continue;
      const numeric = Number(part);
      if (!Number.isFinite(numeric)) {
        throwMalformedTransformError(`Invalid SVG transform argument: ${match[0]}`);
      }
      transformArguments.push(numeric);
    }

    let localMatrix: AffineMatrix;
    if (functionName === 'translate') {
      if (transformArguments.length < 1 || transformArguments.length > 2)
        throwMalformedTransformError(`Invalid translate transform: ${match[0]}`);
      localMatrix = [1, 0, 0, 1, transformArguments[0] ?? 0, transformArguments[1] ?? 0];
    } else if (functionName === 'scale') {
      if (transformArguments.length < 1 || transformArguments.length > 2)
        throwMalformedTransformError(`Invalid scale transform: ${match[0]}`);
      const scaleX = transformArguments[0] ?? 1;
      localMatrix = [scaleX, 0, 0, transformArguments[1] ?? scaleX, 0, 0];
    } else if (functionName === 'matrix') {
      if (transformArguments.length !== 6) throwMalformedTransformError(`Invalid matrix transform: ${match[0]}`);
      localMatrix = [
        transformArguments[0],
        transformArguments[1],
        transformArguments[2],
        transformArguments[3],
        transformArguments[4],
        transformArguments[5],
      ];
    } else {
      throwUnsupportedTransformError(`Unsupported SVG transform: ${functionName}`);
    }

    matrix = hasMatrix ? multiplyAffine(matrix, localMatrix) : localMatrix;
    hasMatrix = true;
    cursor = transformPattern.lastIndex;
  }

  if (cursor < source.length && source.slice(cursor).trim().length > 0) {
    throwMalformedTransformError(`Malformed SVG transform syntax: ${source}`);
  }

  return matrix;
};
