import { NonBlankStringSchema } from '@retikz/foundation';
import { strictObject, enum as zodEnum } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ThemeMode } from '../../shared';

/** 主题名称与明暗模式覆盖配置 */
export const ThemeSchema = strictObject({
  name: NonBlankStringSchema.optional().describe('Inherits the enclosing theme name when omitted.'),
  mode: zodEnum(ThemeMode).optional().describe('Inherits the enclosing theme mode when omitted.'),
}).describe('Sparse Theme override for a Scene or Scope.');

export type IRTheme = ZodInfer<typeof ThemeSchema>;
