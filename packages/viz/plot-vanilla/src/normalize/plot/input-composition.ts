import type { IRPlotFacetConfiguration } from '@retikz/plot';

/** 分面维度输入：字段名简写或完整的分面维度配置 */
export type InputPlotFacetDimension = string | NonNullable<IRPlotFacetConfiguration['row']>;
