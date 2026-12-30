import { PositiveNumberSchema } from '@retikz/foundation';
import type { ZodType, infer as ZodInfer, input as ZodInput } from 'zod';
import { lazy, union, strictObject, number, literal, array } from 'zod';

import { CoordinateSchema } from '../node/coordinate';
import type { IRCoordinate } from '../node/coordinate';
import { NodeSchema } from '../node/node';
import type { IRNode } from '../node/node';
import { PathSchema } from '../path/path';
import type { IRPathBase } from '../path/path';
import { ScopeSchema } from '../scope/scope';
import type { IRScope } from '../scope/scope';
import { ThemeSchema } from '../theme/theme';
import { SceneAnimationTrackSchema } from './animation';
import { CompositeNodeSchema } from './composite';
import type { IRComposite } from './composite';
import { registerRecursiveChildSchema } from './recursive';

/** IR 当前主版本号；只在 schema 出现破坏性变更时递增 */
export const CURRENT_IR_VERSION = 1 as const;

/** 场景与作用域子元素配置 */
export const ChildSchema: ZodType<IRChild, IRChild> = lazy(() =>
  union([
    union([NodeSchema, PathSchema, CoordinateSchema, ScopeSchema]).describe('Built-in scene primitive.'),
    CompositeNodeSchema.describe('A registered domain definition validates additional fields at compile time.'),
  ]),
);

registerRecursiveChildSchema(ChildSchema);

/** 场景显式视口矩形配置 */
export const ViewBoxSchema = strictObject({
  x: number().describe('Left edge in scene units.'),
  y: number().describe('Top edge in scene units.'),
  width: PositiveNumberSchema.describe('Visible width in scene units.'),
  height: PositiveNumberSchema.describe('Visible height in scene units.'),
}).describe('Visible scene rectangle.');

/** 绘图根场景配置 */
export const SceneSchema = strictObject({
  type: literal('scene').describe('Discriminator marking this object as the root scene'),
  version: literal(CURRENT_IR_VERSION).describe('Scene format version, independent of package version.'),
  theme: ThemeSchema.optional().describe(
    'Global scene theme: external name/mode selector and optional inline tokens, dark, defaults, and classes overrides.',
  ),
  children: array(ChildSchema).describe('Ordered top-level scene children; an empty array is allowed.'),
  viewBox: ViewBoxSchema.optional().describe(
    'Explicit framing; when omitted, bounds are computed from content plus padding.',
  ),
  animations: array(SceneAnimationTrackSchema).readonly().optional().describe('Root tracks animate the scene viewBox.'),
}).describe('JSON-serializable scene data describing one drawing.');

/**
 * 场景与作用域的合法子元素类型：节点、路径、坐标点、作用域或复合组件
 * @description 与 `IRScope` 互递归，因此显式声明而非由 schema 直接推导
 */
export type IRChild = IRNode | IRPathBase | IRCoordinate | IRScope | IRComposite;

/** 显式视框 IR 类型 `{ x, y, width, height }` */
export type IRViewBox = ZodInfer<typeof ViewBoxSchema>;

/** retikz 顶层绘制 IR，可序列化 JSON 形式的绘制描述 */
export type IRScene = ZodInput<typeof SceneSchema>;
