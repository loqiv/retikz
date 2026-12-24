import { Side } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import type { TickSet } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotAxisGuide } from '../../../schemas';
import { AxisPlacementKind } from '../../../schemas';

/** 合并 composition/decorations 与 guide 反馈的额外留白 */
export const addMarginReserve = (
  base: Partial<BoundsInsets> | undefined,
  extra: Partial<BoundsInsets> | undefined,
): BoundsInsets => ({
  top: (base?.top ?? 0) + (extra?.top ?? 0),
  right: (base?.right ?? 0) + (extra?.right ?? 0),
  bottom: (base?.bottom ?? 0) + (extra?.bottom ?? 0),
  left: (base?.left ?? 0) + (extra?.left ?? 0),
});

/** 校验四边边距均为非负有限数；任一边非法时抛出 RetikzPlotError */
export const assertNonNegativeMargins = (margins: BoundsInsets): void => {
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const value = margins[side];
    if (!Number.isFinite(value) || value < 0) {
      throw new RetikzPlotError(`plot: margin.${side} must be a non-negative finite number, got ${value}`);
    }
  }
};

/** 空刻度集：某维度无 axis 时给坐标轴下沉上下文的占位 */
export const createEmptyTicks = (): TickSet => ({ values: [], labels: [] });

/** 将 guide 维度映射为坐标角色（polar 将 x/y 分别映射为 angular/radial 以防止同角色重复轴） */
export type AxisRoleOf = (dimension: string) => string;

/** 返回原点坐标轴未显式指定 `tickSide` 时的默认刻度侧（`x` 默认 `bottom`，其余默认 `left`） */
export const defaultOriginAxisTickSideOf = (dimension: string): Side => (dimension === 'x' ? Side.Bottom : Side.Left);

/** 格式化坐标轴放置位置的唯一键，用于检测同位置重复声明；offset 仅作几何位移，不参与唯一性判定 */
export const formatAxisPlacementKey = (guide: IRPlotAxisGuide, roleOf: AxisRoleOf = dimension => dimension): string => {
  const role = roleOf(guide.dimension);
  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) return `${role}:auto`;
  switch (placement.kind) {
    case AxisPlacementKind.Side:
      return `${role}:side:${placement.side}`;
    case AxisPlacementKind.Origin:
      return `${role}:origin:${String(placement.origin ?? 0)}:${placement.tickSide ?? defaultOriginAxisTickSideOf(role)}`;
    default:
      return `${role}:edge:${placement.edge}`;
  }
};

/** 校验同一坐标角色与放置位置上至多只声明一根坐标轴（按 `formatAxisPlacementKey` 判重），重复时抛出 `RetikzPlotError` */
export const assertUniqueAxisPlacement = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  roleOf: AxisRoleOf = dimension => dimension,
): void => {
  const seen = new Set<string>();

  for (const guide of guides) {
    const key = formatAxisPlacementKey(guide, roleOf);
    if (seen.has(key)) {
      throw new RetikzPlotError(
        `plot: duplicate axis for placement "${key}"; one axis per coordinate role and placement`,
      );
    }

    seen.add(key);
  }
};
