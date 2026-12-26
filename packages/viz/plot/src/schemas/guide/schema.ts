import type { infer as ZodInfer } from 'zod';
import { discriminatedUnion } from 'zod';

import { AxisGuideSchema } from './axis';
import { LegendGuideSchema } from './legend';

/** 引导组件配置（坐标轴或图例） */
export const GuideSchema = discriminatedUnion('type', [AxisGuideSchema, LegendGuideSchema]);

/** 引导组件 IR，可为坐标轴或图例 */
export type IRPlotGuide = ZodInfer<typeof GuideSchema>;
