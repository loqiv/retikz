import { PathBaseSchema } from '@retikz/core';
import type { IRPathBase } from '@retikz/core';
import type { ZodType, ZodUnion, infer as ZodInfer, input as ZodInput } from 'zod';
import { literal, never, union } from 'zod';

import { BoundaryRibbonPathOptionsSchema, CenterlineRibbonPathOptionsSchema } from './schema';

type CenterlineRibbonPathInput = Omit<IRPathBase, 'kind' | 'label' | 'children'> & {
  kind: 'ribbon';
  label?: never;
  kindOptions: ZodInput<typeof CenterlineRibbonPathOptionsSchema>;
  children: NonNullable<IRPathBase['children']>;
};

type CenterlineRibbonPathOutput = Omit<IRPathBase, 'kind' | 'label' | 'children'> & {
  kind: 'ribbon';
  label?: never;
  kindOptions: ZodInfer<typeof CenterlineRibbonPathOptionsSchema>;
  children: NonNullable<IRPathBase['children']>;
};

type BoundaryRibbonPathInput = Omit<IRPathBase, 'kind' | 'label' | 'children'> & {
  kind: 'ribbon';
  label?: never;
  kindOptions: ZodInput<typeof BoundaryRibbonPathOptionsSchema>;
  children?: never;
};

type BoundaryRibbonPathOutput = Omit<IRPathBase, 'kind' | 'label' | 'children'> & {
  kind: 'ribbon';
  label?: never;
  kindOptions: ZodInfer<typeof BoundaryRibbonPathOptionsSchema>;
  children?: never;
};

/** 完整流带路径的作者输入 IR 类型，对应 `RibbonPathSchema` 的输入形态 */
export type IRRibbonPath = CenterlineRibbonPathInput | BoundaryRibbonPathInput;

/** 流带路径配置 */
export const RibbonPathSchema: ZodUnion<
  [
    ZodType<CenterlineRibbonPathOutput, CenterlineRibbonPathInput>,
    ZodType<BoundaryRibbonPathOutput, BoundaryRibbonPathInput>,
  ]
> = union([
  PathBaseSchema.extend({
    kind: literal('ribbon'),
    label: never().optional(),
    kindOptions: CenterlineRibbonPathOptionsSchema,
    children: PathBaseSchema.shape.children.unwrap(),
  }),
  PathBaseSchema.extend({
    kind: literal('ribbon'),
    label: never().optional(),
    kindOptions: BoundaryRibbonPathOptionsSchema,
    children: never().optional(),
  }),
]).describe('Complete ribbon subject: centerline requires children; boundary forbids children.') as unknown as ZodUnion<
  [
    ZodType<CenterlineRibbonPathOutput, CenterlineRibbonPathInput>,
    ZodType<BoundaryRibbonPathOutput, BoundaryRibbonPathInput>,
  ]
>;
