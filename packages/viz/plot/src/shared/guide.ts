import type { IRPath } from '@retikz/core';

import type { IRPlotAxisGuide } from '../schemas';

/** 坐标轴网格启用且以对象配置时可用的字段 */
export type AxisGridConfig = Exclude<NonNullable<IRPlotAxisGuide['grid']>, boolean>;

/** 绘制辅助线时可直接交给 Core 路径的样式 */
export type GuidePathStyle = Partial<
  Pick<NonNullable<IRPath['style']>, 'stroke' | 'strokeWidth' | 'opacity' | 'dashPattern' | 'dashOffset' | 'lineCap'>
>;

/** 合并主题和轴配置时还需保留独立的描边不透明度 */
export type GuideLineStyle = GuidePathStyle & {
  drawOpacity?: number;
};
