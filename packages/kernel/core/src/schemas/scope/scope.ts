import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, JsonObjectSchema } from '@retikz/foundation';
import { union, strictObject, literal, boolean, array, number, enum as zodEnum, lazy, string } from 'zod';
import type { input as ZodInput } from 'zod';

import type { IRCoordinate } from '../node/coordinate';
import type { IRNode } from '../node/node';
import type { IRPathBase } from '../path/path';
import { PositionSchema } from '../position/position';
import { NodeTargetSchema } from '../position/target';
import { TransformSchema } from '../position/transform';
import { ElementAnimationTrackSchema } from '../scene/animation';
import type { IRComposite } from '../scene/composite';
import { ElementParticipationSchema } from '../scene/participation';
import { requireRecursiveChildSchema } from '../scene/recursive';
import { ClassValueSchema } from '../theme/class';
import { ClipSchema } from './clip';
import { ScopeDefaultsSchema } from './defaults';
import { ScopeSelfPointSchema } from './self-point';

/**
 * 作用域命名包络的几何形状（闭合枚举）
 * @todo 自定义Scope包络: 评估是否将 ScopeBoundingShape 从闭合枚举扩展为支持自定义包络计算契约
 */
export const ScopeBoundingShape = {
  /** 轴对齐外接矩形（默认） */
  Rectangle: 'rectangle',
  /** 最小外接圆 */
  Circle: 'circle',
} as const;

/** scope 包络形状名联合（'rectangle' | 'circle'） */
export type ScopeBoundingShape = ValueOf<typeof ScopeBoundingShape>;

/** 作用域锚点对齐目标 */
export const ScopePositionTargetSchema = union([PositionSchema, NodeTargetSchema]).describe(
  'Parent-frame Cartesian point or previously resolved Node, Coordinate, or Scope target.',
);

/** 作用域锚点对齐定位配置 */
export const ScopeAnchorPositionSchema = strictObject({
  kind: literal('anchor'),
  target: ScopePositionTargetSchema.describe('Alignment target resolved in the parent coordinate frame.'),
  selfAnchor: ScopeSelfPointSchema.optional().describe(
    'Point on the transformed Scope envelope aligned to target. Omitted fields use center.',
  ),
}).describe('Align a transformed scope point to a parent-frame target.');

/** 作用域原点或锚点定位配置 */
export const ScopePositionSchema = union([PositionSchema, ScopeAnchorPositionSchema]).describe(
  'Parent-frame origin position applied outside local transforms, or final transformed-envelope anchor alignment.',
);

/** 作用域容器属性配置 */
export const ScopePropertiesSchema = strictObject({
  class: ClassValueSchema.optional().describe(
    'Scope classes: matched styles cascade after reset and before defaults; tags apply only to this Scope group.',
  ),
  key: string().optional().describe('Sibling identity for reconciliation, defaulting to the string index.'),
  id: NonBlankStringSchema.optional().describe(
    'Optional reference id for targeting the scope as a whole. Always registers in the parent namespace.',
  ),
  localNamespace: boolean()
    .optional()
    .describe(
      'When true, child node, coordinate, and nested-scope ids stay local to this scope. The scope id itself still registers in the parent namespace.',
    ),
  transforms: array(TransformSchema).optional().describe('Local transforms on all children; the last item acts first.'),
  position: ScopePositionSchema.default([0, 0]).describe(
    'Parent-frame origin position, or final anchor alignment after local transforms. Defaults to [0, 0].',
  ),
  zIndex: number()
    .int()
    .optional()
    .describe(
      'Stacking order of this scope among sibling IR children. Applies to the scope group as one unit, not to children inside it.',
    ),
  clip: ClipSchema.optional().describe(
    'Clip region for this scope in scope-local coordinates. Applies to clipped children through the emitted scope group.',
  ),
  boundingShape: zodEnum(ScopeBoundingShape)
    .optional()
    .describe("Synthetic bounding envelope for this scope's id: rectangle or circle."),
  meta: JsonObjectSchema.optional().describe('Copied unchanged to Scene primitives without affecting compilation.'),
  animations: array(ElementAnimationTrackSchema)
    .optional()
    .describe('Animate the group without affecting layout or propagating tracks to children.'),
  defaults: ScopeDefaultsSchema.optional().describe(
    'Descendant defaults and Scope-chain reset barrier (overrides this Scope class).',
  ),
  ...ElementParticipationSchema.shape,
});

/** 作用域容器配置 */
export const ScopeSchema = strictObject({
  type: literal('scope').describe('Discriminator marking this child as a scope container.'),
  ...ScopePropertiesSchema.shape,
  children: array(lazy(() => requireRecursiveChildSchema())).describe(
    'Scope children: nested nodes, paths, coordinates, scopes, or composites.',
  ),
}).describe(
  'Scope container: groups child IR elements, applies local transforms, and provides cascading style defaults.',
);

/** Scope 锚点定位允许的闭合目标 */
export type IRScopePositionTarget = ZodInput<typeof ScopePositionTargetSchema>;

/** Scope 原点位置或最终锚点对齐 */
export type IRScopePosition = ZodInput<typeof ScopePositionSchema>;

/** 作用域除 `type` 与 `children` 外的完整属性集合 */
export type IRScopeProperties = ZodInput<typeof ScopePropertiesSchema>;

/** 分组容器及其递归子项，支持局部变换和样式继承 */
export type IRScope = IRScopeProperties & {
  /** 固定为 scope 的容器判别字段 */
  type: 'scope';
  /** 按声明顺序处理的节点、路径、坐标点、作用域或复合组件 */
  children: Array<IRNode | IRPathBase | IRCoordinate | IRScope | IRComposite>;
};
