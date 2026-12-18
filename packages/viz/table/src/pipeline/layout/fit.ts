import type { BoundsRect } from '@retikz/math';
import { isFiniteBoundsRect } from '@retikz/math';

import { RetikzTableError } from '../../error';
import type { TableCellFit } from '../../schemas';
import type { TableCellTranslation } from './cell';

export type { TableCellFit };

/** 重放根节点局部坐标系使用的非负轴向缩放比例 */
export type TableCellFitScale = Readonly<{
  /** 横向缩放比例 */
  x: number;
  /** 纵向缩放比例 */
  y: number;
}>;

/** 校验矩形坐标与派生右下端点均为有限值，宽高均为有限非负值 */
const assertBoundsRect = (rect: BoundsRect, name: string): void => {
  if (
    !isFiniteBoundsRect(rect) ||
    rect.width < 0 ||
    rect.height < 0 ||
    !Number.isFinite(rect.x + rect.width) ||
    !Number.isFinite(rect.y + rect.height)
  ) {
    throw new RetikzTableError(`table: Cell ${name} must have finite coordinates and nonnegative dimensions`);
  }
};

/** 校验轴向缩放比例的两个分量均为有限非负数 */
const assertScale = (scale: TableCellFitScale): void => {
  if (!Number.isFinite(scale.x) || !Number.isFinite(scale.y) || scale.x < 0 || scale.y < 0) {
    throw new RetikzTableError('table: Cell fit scale must contain finite nonnegative x and y');
  }
};

/** 仅在源尺寸为正时计算单轴缩放比，源尺寸为 0 时返回 `undefined` */
const ratioForPositiveSourceAxis = (targetSize: number, sourceSize: number): number | undefined =>
  sourceSize > 0 ? targetSize / sourceSize : undefined;

/** 根据内容分配边界、内容区边界与适配策略计算轴向缩放比例；结果非有限时抛出错误 */
export const calculateTableCellFitScale = (
  sourceAllocationBounds: BoundsRect,
  contentBox: BoundsRect,
  fit: TableCellFit,
): TableCellFitScale => {
  let scale: TableCellFitScale;

  switch (fit) {
    case 'none':
      scale = { x: 1, y: 1 };
      break;
    case 'stretch':
      scale = {
        x: sourceAllocationBounds.width > 0 ? contentBox.width / sourceAllocationBounds.width : 1,
        y: sourceAllocationBounds.height > 0 ? contentBox.height / sourceAllocationBounds.height : 1,
      };
      break;
    case 'contain':
    case 'cover': {
      const ratios = [
        ratioForPositiveSourceAxis(contentBox.width, sourceAllocationBounds.width),
        ratioForPositiveSourceAxis(contentBox.height, sourceAllocationBounds.height),
      ].filter((ratio): ratio is number => ratio !== undefined);
      const value = ratios.length === 0 ? 1 : fit === 'contain' ? Math.min(...ratios) : Math.max(...ratios);
      scale = { x: value, y: value };
      break;
    }
    default:
      return fit satisfies never;
  }

  assertScale(scale);

  return scale;
};

/** 将内容边界经轴向缩放与表格局部平移投影到目标坐标系；结果非有限或为负时抛出错误 */
export const projectTableCellBounds = (
  bounds: BoundsRect,
  scale: TableCellFitScale,
  translation: TableCellTranslation,
): BoundsRect => {
  const projected = {
    x: bounds.x * scale.x + translation.x,
    y: bounds.y * scale.y + translation.y,
    width: bounds.width * scale.x,
    height: bounds.height * scale.y,
  };
  assertBoundsRect(projected, 'projected bounds');

  return projected;
};
