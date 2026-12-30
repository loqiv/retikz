import { JsonObjectSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, boolean, preprocess, strictObject, string, enum as zodEnum, union } from 'zod';
import type { RefinementCtx, ZodType, infer as ZodInfer } from 'zod';

import { COMPOSITE_DEFAULT_KEY_PATTERN } from '../theme/class';
import type { CompositeDefaultKey } from '../theme/class';
import {
  defaultsKeyConstraints,
  preprocessDefaultsObject,
  refineDefaultsKeys,
  styleDefaultsBaseShape,
} from '../theme/defaults';
import type { IRStyleDefaults } from '../theme/defaults';

const SCOPE_RESET_CHANNEL_ERROR =
  'Expected a Core channel ("position", "node", "path") or composite default key ("namespace:type").';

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

const ScopeResetCompositeKeySchema = string()
  .regex(COMPOSITE_DEFAULT_KEY_PATTERN, { error: SCOPE_RESET_CHANNEL_ERROR })
  .describe('Composite default channel in namespace:type form.') as ZodType<CompositeDefaultKey, CompositeDefaultKey>;

const ScopeResetChannelSchema = union([zodEnum(StyleChannel), ScopeResetCompositeKeySchema], {
  error: SCOPE_RESET_CHANNEL_ERROR,
});

/** 作用域继承屏障配置，可全部截断或按内置通道与复合默认键精准截断外层 Scope 覆写 */
export const ScopeResetSchema = union([boolean(), array(ScopeResetChannelSchema)]).describe(
  'Inheritance barrier for enclosing Scope.defaults and Scope.class; clears accumulated Scope overrides for all or listed Core channels and namespace:type composite keys, falling back to theme.defaults.',
);

/** 作用域后代默认样式与继承屏障 */
export const ScopeDefaultsSchema: ZodType<IRScopeDefaults, IRScopeDefaults> = preprocess(
  (value: IRScopeDefaults, context: RefinementCtx) => preprocessDefaultsObject(value, context, true),
  strictObject({ ...styleDefaultsBaseShape, reset: ScopeResetSchema.optional() })
    .catchall(JsonObjectSchema)
    .superRefine((value, context) => refineDefaultsKeys(value, context, true))
    .meta({
      ...defaultsKeyConstraints,
      description: 'Scope-local defaults and their Scope-chain inheritance barrier.',
    }),
);

/** 作用域可按内置通道或复合默认键截断继承 */
export type IRScopeDefaults = IRStyleDefaults & { reset?: ZodInfer<typeof ScopeResetSchema> };
