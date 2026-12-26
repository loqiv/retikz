import type { Transform } from '@retikz/core';

import { roundSvgCoordinate } from '../_shared';

const IDENTITY_SCALE_EPSILON = 1e-9;

const normalizeZero = (value: number): number => (Object.is(value, -0) ? 0 : value);

const roundScaleAxis = (value: number): number => {
  if (value === 0) return 0;
  const rounded = normalizeZero(Number(value.toPrecision(6)));
  if (rounded === 0 || (Math.abs(value - 1) > IDENTITY_SCALE_EPSILON && rounded === 1)) {
    return normalizeZero(value);
  }
  return rounded;
};

/** 将结构化变换列表按顺序拼接为 SVG `transform` 属性字符串；跳过恒等项，全部省略或输入为空时返回 `undefined` */
export const buildTransform = (transforms: ReadonlyArray<Transform> | undefined): string | undefined => {
  if (!transforms || transforms.length === 0) return undefined;

  const tokens: Array<string> = [];

  for (const t of transforms) {
    switch (t.kind) {
      case 'translate': {
        const x = roundSvgCoordinate(t.x);
        const y = roundSvgCoordinate(t.y);
        if (x === 0 && y === 0) continue;
        tokens.push(`translate(${x} ${y})`);
        break;
      }
      case 'rotate': {
        const degrees = roundSvgCoordinate(t.degrees);
        if (degrees === 0) continue;
        if (t.cx === undefined && t.cy === undefined) {
          tokens.push(`rotate(${degrees})`);
        } else {
          tokens.push(`rotate(${degrees} ${roundSvgCoordinate(t.cx ?? 0)} ${roundSvgCoordinate(t.cy ?? 0)})`);
        }
        break;
      }
      case 'scale': {
        const sy = t.y ?? t.x;
        const isIdentity =
          Math.abs(t.x - 1) <= IDENTITY_SCALE_EPSILON &&
          Math.abs(sy - 1) <= IDENTITY_SCALE_EPSILON &&
          Math.abs(t.x - sy) <= IDENTITY_SCALE_EPSILON;
        if (isIdentity) continue;
        let rx = roundScaleAxis(t.x);
        let ry = roundScaleAxis(sy);
        if (Math.abs(t.x - sy) > IDENTITY_SCALE_EPSILON && rx === ry) {
          rx = normalizeZero(t.x);
          ry = normalizeZero(sy);
        }
        tokens.push(rx === ry ? `scale(${rx})` : `scale(${rx} ${ry})`);
        break;
      }
      default: {
        const exhaustive: never = t;
        return exhaustive;
      }
    }
  }

  return tokens.length > 0 ? tokens.join(' ') : undefined;
};
