import { createRound, DEFAULT_PRECISION } from '@retikz/core';
import type { Transform } from '@retikz/core';

const defaultRound = createRound(DEFAULT_PRECISION);

/** 将结构化变换列表按顺序拼接为 SVG `transform` 属性字符串；输入为空时返回 `undefined` */
export const buildTransform = (
  transforms: ReadonlyArray<Transform> | undefined,
  round?: (n: number) => number,
): string | undefined => {
  if (!transforms || transforms.length === 0) return undefined;

  const tokens: Array<string> = [];
  const roundCoordinate = round ?? defaultRound;

  for (const t of transforms) {
    switch (t.kind) {
      case 'translate':
        tokens.push(`translate(${roundCoordinate(t.x)} ${roundCoordinate(t.y)})`);
        break;
      case 'rotate':
        if (t.cx === undefined && t.cy === undefined) {
          tokens.push(`rotate(${roundCoordinate(t.degrees)})`);
        } else {
          tokens.push(
            `rotate(${roundCoordinate(t.degrees)} ${roundCoordinate(t.cx ?? 0)} ${roundCoordinate(t.cy ?? 0)})`,
          );
        }
        break;
      case 'scale': {
        const sy = t.y ?? t.x;
        tokens.push(`scale(${round ? round(t.x) : t.x} ${round ? round(sy) : sy})`);
        break;
      }
      default: {
        const exhaustive: never = t;
        return exhaustive;
      }
    }
  }

  return tokens.join(' ');
};
