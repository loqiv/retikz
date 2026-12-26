import { discriminatedUnion } from 'zod';
import type { ZodType, input as ZodInput } from 'zod';

import type { IRPlotIntervalMark } from './interval';
import { IntervalMarkSchema } from './interval';
import type { IRPlotLinkMark } from './link';
import { LinkMarkSchema } from './link';
import type { IRPlotPathMark } from './path';
import { PathMarkSchema } from './path';
import type { IRPlotPointMark } from './point';
import { PointMarkSchema } from './point';

/** 图元类型判别联合 */
const MarkUnionSchema = discriminatedUnion('type', [
  PointMarkSchema,
  PathMarkSchema,
  LinkMarkSchema,
  IntervalMarkSchema,
]).describe('Mark union: point, path, link, and interval marks');

/** Plot 图元联合配置（点、路径、连线、区间） */
export const MarkSchema: ZodType<IRPlotMark, ZodInput<typeof MarkUnionSchema>> = MarkUnionSchema;

/** Plot 图元声明 */
export type IRPlotMark = IRPlotPointMark | IRPlotPathMark | IRPlotLinkMark | IRPlotIntervalMark;
