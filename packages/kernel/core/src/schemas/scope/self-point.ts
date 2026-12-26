import { union, literal } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { PositionSchema } from '../position/position';
import { AnchorRefSchema } from '../position/target';

/** 作用域局部坐标系参照点 */
export const ScopeSelfPointSchema = union([literal('origin'), AnchorRefSchema, PositionSchema]).describe(
  'Point on the intrinsic Scope envelope, the local origin, or an explicit local Cartesian point.',
);

/** Scope 固有局部坐标系中的自身参照点 */
export type IRScopeSelfPoint = ZodInfer<typeof ScopeSelfPointSchema>;
