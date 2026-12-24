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

/** 校验点、路径、连接与区间图元 */
const MarkUnionSchema = discriminatedUnion('type', [
  PointMarkSchema,
  PathMarkSchema,
  LinkMarkSchema,
  IntervalMarkSchema,
]).describe('Mark union: point, path, link, and interval marks');

/** 图元的公开解析契约，避免将内部 schema 组合展开到整个 Plot 声明 */
export const MarkSchema: ZodType<IRPlotMark, ZodInput<typeof MarkUnionSchema>> = MarkUnionSchema;

/** Plot 图元声明 */
export type IRPlotMark = IRPlotPointMark | IRPlotPathMark | IRPlotLinkMark | IRPlotIntervalMark;
