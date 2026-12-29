import type { Transform } from '@retikz/core';

import { roundSvgCoordinate } from '../_shared';

const IDENTITY_SCALE_EPSILON = 1e-9;

const normalizeZero = (value: number): number => (Object.is(value, -0) ? 0 : value);

/** ⚡纯数值快速路径实现 6 位有效数字舍入，避免常规缩放值反复调用 toPrecision(6) 字符串往返 */
const roundScaleAxis = (value: number): number => {
  if (value === 0) return 0;
  const abs = value < 0 ? -value : value;
  let rounded: number;
  if (Number.isInteger(value) && abs < 1e6) {
    rounded = value;
  } else if (abs >= 1e-4 && abs < 1e6) {
    const exponent = Math.floor(Math.log10(abs));
    const factor = 10 ** (5 - exponent);
    const scaled = Math.round(abs * factor) / factor;
    rounded = value < 0 ? -scaled : scaled;
  } else {
    rounded = normalizeZero(Number(value.toPrecision(6)));
  }
  if (rounded === 0 || (Math.abs(value - 1) > IDENTITY_SCALE_EPSILON && rounded === 1)) {
    return normalizeZero(value);
  }
  return rounded;
};

const formatSingleTransform = (t: Transform): string | undefined => {
  switch (t.kind) {
    case 'translate': {
      const x = roundSvgCoordinate(t.x);
      const y = roundSvgCoordinate(t.y);
      return x === 0 && y === 0 ? undefined : `translate(${x} ${y})`;
    }
    case 'rotate': {
      const degrees = roundSvgCoordinate(t.degrees);
      if (degrees === 0) return undefined;
      if (t.cx === undefined && t.cy === undefined) return `rotate(${degrees})`;
      return `rotate(${degrees} ${roundSvgCoordinate(t.cx ?? 0)} ${roundSvgCoordinate(t.cy ?? 0)})`;
    }
    case 'scale': {
      const sy = t.y ?? t.x;
      const isIdentity =
        Math.abs(t.x - 1) <= IDENTITY_SCALE_EPSILON &&
        Math.abs(sy - 1) <= IDENTITY_SCALE_EPSILON &&
        Math.abs(t.x - sy) <= IDENTITY_SCALE_EPSILON;
      if (isIdentity) return undefined;
      let rx = roundScaleAxis(t.x);
      let ry = roundScaleAxis(sy);
      if (Math.abs(t.x - sy) > IDENTITY_SCALE_EPSILON && rx === ry) {
        rx = normalizeZero(t.x);
        ry = normalizeZero(sy);
      }
      return rx === ry ? `scale(${rx})` : `scale(${rx} ${ry})`;
    }
    default: {
      const exhaustive: never = t;
      return exhaustive;
    }
  }
};

/** 将结构化变换列表按顺序拼接为 SVG `transform` 属性字符串；跳过恒等项，全部省略或输入为空时返回 `undefined` */
export const buildTransform = (transforms: ReadonlyArray<Transform> | undefined): string | undefined => {
  if (!transforms || transforms.length === 0) return undefined;
  // ⚡单变换快路径直接返回字符串，免分配 tokens 数组
  if (transforms.length === 1) return formatSingleTransform(transforms[0]);

  let result = '';
  for (const transform of transforms) {
    const token = formatSingleTransform(transform);
    if (token === undefined) continue;
    result = result.length === 0 ? token : `${result} ${token}`;
  }

  return result.length > 0 ? result : undefined;
};
