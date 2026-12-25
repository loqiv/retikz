import { Side } from '@retikz/core';

import { RetikzPlotError } from '../../../error';
import type { IRPlotAxisGuide } from '../../../schemas';
import { AxisPlacementKind } from '../../../schemas';

/** 将 guide 维度映射为坐标角色（polar 将 x/y 分别映射为 angular/radial 以防止同角色重复轴） */
export type AxisRoleOf = (dimension: string) => string;

/** 返回原点坐标轴未显式指定 `tickSide` 时的默认刻度侧（`x` 默认 `bottom`，其余默认 `left`） */
export const defaultOriginAxisTickSideOf = (dimension: string): Side => (dimension === 'x' ? Side.Bottom : Side.Left);

/** 格式化坐标轴放置位置的唯一键，用于检测同位置重复声明；offset 仅作几何位移，不参与唯一性判定 */
const formatAxisPlacementKey = (guide: IRPlotAxisGuide, roleOf: AxisRoleOf = dimension => dimension): string => {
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
