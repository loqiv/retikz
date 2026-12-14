import type { Position } from '@retikz/math';
import { DEG_TO_RAD, RAD_TO_DEG, normalizeDegrees } from '@retikz/math';

import type { IRBoundaryLabel } from '../../schemas';

/** 根据外向轴解析文字旋转，保持 Node 既有翻转语义 */
export const calculateLabelRotation = (
  rotate: IRBoundaryLabel['rotate'],
  keepUpright: boolean | undefined,
  outward: Position,
): number => {
  if (rotate === undefined || rotate === 'none') return 0;

  let degrees =
    typeof rotate === 'number'
      ? rotate
      : Math.atan2(outward[1], outward[0]) * RAD_TO_DEG + (rotate === 'tangent' ? 90 : 0);
  const normalized = normalizeDegrees(degrees);
  if (keepUpright && normalized > 90 && normalized < 270) degrees += 180;

  return degrees;
};

/** 旋转文字布局框沿单位向量的半投影长度 */
export const calculateLabelProjectedHalfExtent = (
  vector: Position,
  width: number,
  height: number,
  degrees: number,
): number => {
  const angle = degrees * DEG_TO_RAD;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return (
    (Math.abs(vector[0] * cos + vector[1] * sin) * width) / 2 +
    (Math.abs(-vector[0] * sin + vector[1] * cos) * height) / 2
  );
};

/** 按既有折行规则访问可断单元，连续空白作为一个空格 */
export const visitTextTokens = (text: string, visit: (token: string) => void): void => {
  /** CJK / 全角字符范围：无需空白分隔，折行时可按单字符切分 */
  const isCjk = (character: string): boolean => {
    const codePoint = character.codePointAt(0) ?? 0;
    return (
      (codePoint >= 0x3000 && codePoint <= 0x303f) ||
      (codePoint >= 0x3040 && codePoint <= 0x30ff) ||
      (codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
      (codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xff00 && codePoint <= 0xffef)
    );
  };

  // ⚡逐单元交付，不为最宽值聚合构造整份 token 数组
  for (const segment of text.split(/(\s+)/)) {
    if (segment === '') continue;
    if (/^\s+$/.test(segment)) {
      visit(' ');
      continue;
    }

    let run = '';

    for (const character of segment) {
      if (isCjk(character)) {
        if (run) {
          visit(run);
          run = '';
        }

        visit(character);
      } else {
        run += character;
      }
    }

    if (run) visit(run);
  }
};
