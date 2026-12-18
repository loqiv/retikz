import { ArrowStyleSchema } from '@retikz/core';
import { boolean, strictObject, union } from 'zod';

import { OpenBorderSchema } from './open-border';

/**
 * 校验线性集合单个进出操作指示箭头的显示开关与外观配置（布尔控制显隐，对象可覆写 `style` 与 `arrowDetail`）
 * @default false
 */
export const OperationArrowSchema = union([
  boolean(),
  OpenBorderSchema.pick({ style: true }).extend({
    arrowDetail: ArrowStyleSchema.optional().describe(
      'Appearance of the terminal arrow tip; custom registered shapes are supported.',
    ),
  }),
])
  .default(false)
  .describe('Operation arrow; true uses the default appearance and false hides it.');

/**
 * 校验线性集合首尾操作指示箭头配置（布尔统一控制两侧，对象独立配置 `input`/`output` 且省略侧隐藏）
 * @default false
 */
export const CollectionArrowSchema = union([
  boolean(),
  strictObject({
    input: OperationArrowSchema.describe('Incoming operation arrow; omitted means hidden.'),
    output: OperationArrowSchema.describe('Outgoing operation arrow; omitted means hidden.'),
  }),
])
  .default(false)
  .describe('Operation arrows; boolean controls both sides, object configures each side independently.');
