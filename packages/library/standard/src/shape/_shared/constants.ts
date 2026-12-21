import type { ValueOf } from '@retikz/foundation';

/** Standard Shape 家族复合组件在 Core 中注册使用的类型标识 */
export const StandardShapeType = {
  /** 圆弧或椭圆弧图形 */
  Arc: 'arc',
  /** 圆形图形 */
  Circle: 'circle',
  /** 椭圆图形 */
  Ellipse: 'ellipse',
  /** 正多边形图形 */
  Polygon: 'polygon',
  /** 矩形图形 */
  Rectangle: 'rectangle',
  /** 扇形或圆环扇形图形 */
  Sector: 'sector',
  /** 星形图形 */
  Star: 'star',
} as const;

/** Standard Shape 家族复合组件类型标识取值 */
export type StandardShapeType = ValueOf<typeof StandardShapeType>;
