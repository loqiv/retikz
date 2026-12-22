import type { infer as ZodInfer } from 'zod';
import { discriminatedUnion } from 'zod';

import { AxisGuideSchema } from './axis';
import { LegendGuideSchema } from './legend';

/** 校验坐标轴或图例两类绘图辅助组件 */
export const GuideSchema = discriminatedUnion('type', [AxisGuideSchema, LegendGuideSchema]);

/** 引导组件 IR，可为坐标轴或图例 */
export type IRPlotGuide = ZodInfer<typeof GuideSchema>;
