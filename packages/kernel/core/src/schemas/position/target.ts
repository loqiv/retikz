import { NormalizedFractionSchema, createOpenStringSchema, NonBlankStringSchema } from '@retikz/foundation';
import { enum as zodEnum, lazy, literal, number, strictObject, tuple, union } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import { Anchor, CenterAnchor, Side } from '../../shared';
import { BoundarySchema } from '../node/boundary';
import type { IROffsetPosition, IRPolarPosition, IRPosition } from './position';
import { OffsetPositionSchema, PolarPositionSchema, PositionSchema } from './position';

/** 校验真实形状边界上按边及比例指定的锚点 */
export const BoundaryAnchorRefSchema = strictObject({
  side: zodEnum(Side),
  fraction: NormalizedFractionSchema.describe(
    'Proportion along the edge; top/bottom run left to right, right/left run top to bottom.',
  ),
}).describe('Point on a shape boundary edge.');

/** 校验节点提供的自定义锚点名称 */
const NamedAnchorRefSchema = createOpenStringSchema({ ...CenterAnchor, ...Anchor });

/** 校验命名锚点、角度或边界比例点形式的锚点引用 */
export const AnchorRefSchema = union([
  NamedAnchorRefSchema.describe(
    'Named anchor: canonical anchor or shape-specific anchor. Unknown names fail at compile time.',
  ),
  number().describe('Angle anchor in degrees (boundary point in that direction)'),
  BoundaryAnchorRefSchema,
]);

/** 校验对节点、坐标或已解析作用域的标识引用及可选锚点和世界坐标偏移 */
export const NodeTargetSchema = strictObject({
  id: NonBlankStringSchema.describe('Referenced Node, Coordinate, or resolved Scope id.'),
  anchor: AnchorRefSchema.optional().describe('The consuming position or path determines the anchor when omitted.'),
  offset: tuple([number(), number()]).optional().describe('World-space offset applied after resolving the anchor.'),
  boundary: BoundarySchema.optional().describe(
    'Per-endpoint override of the target node connection surface. Used for auto-clipped endpoints and standard direction or angle anchors.',
  ),
}).describe('Direct references to resolved targets use an object with id, not a bare id string.');

/** Node 锚点对锚点定位结构 */
export const AnchorPositionSchema = strictObject({
  kind: literal('anchor'),
  target: NodeTargetSchema.describe(
    'Already-laid-out Node, Coordinate, or resolved Scope target. An omitted target anchor means center in this context.',
  ),
  selfAnchor: AnchorRefSchema.optional().describe(
    'Anchor on the current node to align with the target point. Defaults to center.',
  ),
}).describe('Positions a Node by aligning one of its anchors with an already-laid-out target anchor.');

/** 递归校验不依赖路径相对游标的绝对目标 */
export const AbsoluteTargetSchema: ZodType<IRAbsoluteTarget, IRAbsoluteTarget> = lazy(() =>
  union([PositionSchema, PolarPositionSchema, NodeTargetSchema, OffsetPositionSchema, BetweenPositionSchema]),
);

/** 校验编译时从两端点按归一化比例求得的位置 */
export const BetweenPositionSchema = strictObject({
  between: tuple([AbsoluteTargetSchema, AbsoluteTargetSchema]).describe('Path-relative endpoints are not supported.'),
  fraction: NormalizedFractionSchema.describe('Proportion from the first endpoint to the second endpoint.'),
}).describe('Interpolate between two absolute endpoints.');

/** anchor 引用：命名 anchor / 角度 / 边上比例点 */
export type IRAnchorRef = ZodInfer<typeof AnchorRefSchema>;

/** Node / Coordinate / 已解析 Scope 引用对象：`{ id, anchor?, offset?, boundary? }` */
export type IRNodeTarget = ZodInfer<typeof NodeTargetSchema>;

/**
 * Node 锚点对锚点定位
 * @description 当前 Node 完成自身布局后，整体平移，使 `selfAnchor` 与 `target` 解析出的全局点重合
 */
export type IRAnchorPosition = ZodInfer<typeof AnchorPositionSchema>;

/** 不依赖上一段路径游标的目标位置，支持坐标、引用和嵌套定位 */
export type IRAbsoluteTarget = IRPosition | IRPolarPosition | IRNodeTarget | IROffsetPosition | IRBetweenPosition;

/** 按比例选取两个目标之间的位置 */
export type IRBetweenPosition = {
  /** 依次指定插值起点与终点，可使用命名位置或嵌套插值 */
  between: [IRAbsoluteTarget, IRAbsoluteTarget];
  /** 起点到终点的插值比例，0 为起点、1 为终点 */
  fraction: number;
};
