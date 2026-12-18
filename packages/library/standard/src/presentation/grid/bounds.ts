import type { IRGrid } from './schema';

/** 统一投影到网格局部坐标系后的矩形数值边界 */
export type GridNumericBounds = {
  /** 网格局部范围的左边界横坐标 */
  minX: number;
  /** 网格局部范围的上边界纵坐标 */
  minY: number;
  /** 网格局部范围的右边界横坐标 */
  maxX: number;
  /** 网格局部范围的下边界纵坐标 */
  maxY: number;
  /** 中心加宽高模式保留的整体定位目标（支持直角或极坐标），编译时通过外层平移作用域生效；双角点模式无此字段 */
  position?: Extract<IRGrid['bounds'], { position: unknown }>['position'];
};

/** 将双角点或中心点加宽高两种网格边界写法统一换算为局部数值范围，后者同时保留 `position` 供编译阶段平移定位 */
export const calculateGridBounds = (bounds: IRGrid['bounds']): GridNumericBounds => {
  if ('start' in bounds) {
    const [startX, startY] = bounds.start;
    const [endX, endY] = bounds.end;

    return {
      minX: Math.min(startX, endX),
      minY: Math.min(startY, endY),
      maxX: Math.max(startX, endX),
      maxY: Math.max(startY, endY),
    };
  }

  return {
    position: bounds.position,
    minX: -bounds.width / 2,
    minY: -bounds.height / 2,
    maxX: bounds.width / 2,
    maxY: bounds.height / 2,
  };
};
