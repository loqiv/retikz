import type { IRPlotFacetConfiguration } from '@retikz/plot';

import type { ScaffoldTrack } from './contracts';

/** 分面维度输入：字段名简写或完整的分面维度配置 */
export type InputPlotFacetDimension = string | NonNullable<IRPlotFacetConfiguration['row']>;

/** 单条共享轨道声明属性 */
export type InputPlotTrack = ScaffoldTrack;
