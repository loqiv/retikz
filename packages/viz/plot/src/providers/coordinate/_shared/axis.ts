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

/** 空刻度集：某维度无 axis 时给 GuideContext 的占位 */
export const createEmptyTicks = (): TickSet => ({ values: [], labels: [] });

/**
 * guide 维度到坐标角色的映射函数
 * @description cartesian / custom coordinate 的 guide.dimension 可直接作为角色；polar 会把 x/y 分别映射为 angular/radial，
 *   从而禁止同时声明两个指向同一极坐标角色的 axis
 */
export type AxisRoleOf = (dimension: string) => string;

/**
 * 返回原点坐标轴未显式指定 `tickSide` 时的默认刻度侧
 * @param dimension 坐标轴绑定的维度或角色名
 * @returns `x` 维度默认返回 `bottom`，其余维度默认返回 `left`
 */
export const defaultOriginAxisTickSideOf = (dimension: string): Side => (dimension === 'x' ? Side.Bottom : Side.Left);

/** 计算坐标轴放置位置的归一化唯一键，用于检测同位置重复声明；offset 仅作几何位移，不参与唯一性判定 */
export const axisPlacementKeyOf = (guide: IRPlotAxisGuide, roleOf: AxisRoleOf = dimension => dimension): string => {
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

/**
 * 校验同一坐标角色与放置位置上至多只声明一根坐标轴
 * @description 同一角色可放置在不同边或原生边上，仅完全相同的归一化放置键视为重复
 * @param guides 当前视图内的坐标轴引导组件列表
 * @param roleOf 将 `guide.dimension` 归一化为坐标角色的映射函数，默认原样返回
 * @throws {RetikzPlotError} 当存在两根坐标轴生成相同放置键时抛出
 */
export const assertUniqueAxisPlacement = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  roleOf: AxisRoleOf = dimension => dimension,
): void => {
  const seen = new Set<string>();

  for (const guide of guides) {
    const key = axisPlacementKeyOf(guide, roleOf);
    if (seen.has(key)) {
      throw new RetikzPlotError(
        `plot: duplicate axis for placement "${key}"; one axis per coordinate role and placement`,
      );
    }

    seen.add(key);
  }
};
