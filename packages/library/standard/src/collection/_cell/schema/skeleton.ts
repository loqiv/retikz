import { NonNegativeIntegerSchema } from '@retikz/foundation';
import { array, never, strictObject, string, union } from 'zod';

/** 校验一维集合互斥的骨架槽位配置：`{ count }` 生成指定数量空格，`{ labels }` 按序生成文本格（空串视为空格） */
export const LinearCellSkeletonSchema = union([
  strictObject({
    count: NonNegativeIntegerSchema.describe('Number of contentless cells.'),
    labels: never().optional().describe('Not accepted in this input branch.'),
  }),
  strictObject({
    labels: array(string()).describe(
      'Inside-cell plain text in order; empty text means absent content. Length determines cell count.',
    ),
    count: never().optional().describe('Not accepted in this input branch.'),
  }),
]).describe('Schematic cells from either a count or symbolic labels, without real data.');
