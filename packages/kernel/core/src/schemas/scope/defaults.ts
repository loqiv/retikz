import type { ValueOf } from '@retikz/foundation';
import { array, boolean, enum as zodEnum, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { StyleDefaultsSchema } from '../theme/defaults';

/** 样式继承通道标识，供作用域 `reset` 按通道切断外层 Scope 继承 */
export const StyleChannel = {
  /** 定位默认配置通道 */
  Position: 'position',
  /** node 默认样式通道 */
  Node: 'node',
  /** path 默认样式通道 */
  Path: 'path',
} as const;

/** 样式继承通道标识类型 */
export type StyleChannel = ValueOf<typeof StyleChannel>;

/** 作用域后代默认样式与继承屏障 */
export const ScopeDefaultsSchema = StyleDefaultsSchema.extend({
  reset: union([boolean(), array(zodEnum(StyleChannel))])
    .optional()
    .describe(
      'Inheritance barrier for enclosing Scope.defaults only; clears accumulated Scope overrides for all or listed channels and falls back to theme.defaults (built-in + external + inline).',
    ),
}).describe('Scope-local descendant defaults and their Scope-chain inheritance barrier.');

export type IRScopeDefaults = ZodInfer<typeof ScopeDefaultsSchema>;
