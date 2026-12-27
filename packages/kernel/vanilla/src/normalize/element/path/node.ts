import type { IRNodeTarget } from '@retikz/core';
import { Anchor, CenterAnchor, isAnchor } from '@retikz/core';
import { assertNonEmptyString } from '@retikz/foundation';

import { RetikzVanillaError, RetikzVanillaErrorCode } from '../../../error';

/** 纯数字识别 `A.30` / `A.-45` / `A.180.5` */
const ANGLE_RE = /^-?\d+(\.\d+)?$/;

const DECIMAL_NUMBER_RE = /^-?\d+\.\d+$/;

/** 将字符串节点引用简写（`'id'`、`'id.anchor'`、`'id.角度'`）解析为标准 `IRNodeTarget`；非法格式抛出 `RetikzVanillaError` */
export const parseNodeTarget = (shorthand: string): IRNodeTarget => {
  if (DECIMAL_NUMBER_RE.test(shorthand)) {
    throw new RetikzVanillaError(
      RetikzVanillaErrorCode.Normalize,
      `parseNodeTarget: '${shorthand}' looks like a numeric coordinate; use [x, y] for coordinates or object form for ids containing '.'`,
    );
  }

  const dot = shorthand.indexOf('.');
  const id = dot < 0 ? shorthand : shorthand.slice(0, dot);

  // 空 id（`''` / `'.top'`）fail-fast——否则产出 NodeTargetSchema 非法的 `{ id: '' }`，
  // 流到 compile 会误报"undefined node id ''"（拼写错误被当成缺节点）
  assertNonEmptyString(
    id,
    'id',
    () => new RetikzVanillaError(RetikzVanillaErrorCode.Normalize, `parseNodeTarget: empty node id in '${shorthand}'`),
  );

  if (dot < 0) return { id };

  const tail = shorthand.slice(dot + 1);
  if (ANGLE_RE.test(tail)) {
    const anchor = Number(tail);
    if (!Number.isFinite(anchor)) {
      throw new RetikzVanillaError(
        RetikzVanillaErrorCode.Normalize,
        `parseNodeTarget: non-finite angle in '${shorthand}'`,
      );
    }
    return { id, anchor };
  }

  if (!isAnchor(tail)) {
    throw new RetikzVanillaError(
      RetikzVanillaErrorCode.Normalize,
      `parseNodeTarget: unknown anchor '${tail}' in '${shorthand}' (supports: ${[CenterAnchor.Center, ...Object.values(Anchor)].join(', ')}); for ids containing '.' or shape-specific anchors, use the object form { id, anchor }`,
    );
  }

  return { id, anchor: tail };
};
