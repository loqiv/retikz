import type { Transform } from '@retikz/core';

/** 默认 round：保留 2 位小数，配 compile/scene/layout 的默认 */
const defaultRound = (n: number) => Math.round(n * 100) / 100;

/**
 * 将结构化变换列表转换为 SVG `transform` 属性字符串
 * @description 按数组顺序拼接；缩放省略 `y` 时等比取 `x`，旋转省略中心时绕原点
 * @param transforms 结构化变换列表
 * @param round 可选的数值取整函数；默认位置与角度保留 2 位小数，缩放倍率保留原精度
 * @returns SVG `transform` 属性值；输入为空或 `undefined` 时返回 `undefined`
 */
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
