import {
  BendAngleSchema,
  BendDirection,
  BendInAngleSchema,
  BendLoosenessSchema,
  BendOutAngleSchema,
  PositionSchema,
  SmoothTensionSchema,
} from '@retikz/core';
import type { CompositeArtifact } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { LayoutArtifactRectSchema } from '@retikz/layout';
import { array, discriminatedUnion, enum as zodEnum, lazy, literal, strictObject, tuple, union } from 'zod';
import type { infer as ZodInfer, ZodType } from 'zod';

import { createLinkArtifactBoundsSchema } from '../../_link';
import type { LINK_NAMESPACE, LinkType } from '../../_link';
import { FlowRoutingKind } from '../shared';
import { FlowEndpointTargetSchema, FlowOrthogonalRoutingSchema } from './schema';

/** 校验 Flow 外框或区域的分配矩形与可见矩形 */
export const FlowArtifactBoundsSchema = createLinkArtifactBoundsSchema('Flow').describe(
  'Allocation and visual bounds for one Flow frame or region.',
);

/** 校验单个 Flow 节点在局部坐标系中的最终布局边界 */
export const FlowLeafArtifactSchema = strictObject({
  id: NonBlankStringSchema.describe('Authored Flow element identity.'),
  kind: literal('node').describe('Flow Node artifact discriminator.'),
  bounds: LayoutArtifactRectSchema.describe('Final element layout bounds in Flow-local coordinates.'),
}).describe('Final layout geometry for one Flow leaf element.');

/** 递归校验节点、可见分组及不可见布局容器的几何结果 */
export const FlowElementArtifactSchema: ZodType<FlowElementArtifactSchemaOutput> = lazy(() =>
  union([FlowLeafArtifactSchema, FlowGroupArtifactSchema, FlowLayoutArtifactSchema]),
);

const flowArtifactScopeShape = {
  id: NonBlankStringSchema.describe('Authored Flow scope identity.'),
  bounds: LayoutArtifactRectSchema.describe('Final scope layout bounds in Flow-local coordinates.'),
  elements: array(FlowElementArtifactSchema).nonempty().describe('Non-empty recursive authored containment tree.'),
};

/** 校验可见 Flow 分组及其递归子元素的布局结果 */
export const FlowGroupArtifactSchema: ZodType<FlowGroupArtifactSchemaOutput> = strictObject({
  ...flowArtifactScopeShape,
  kind: literal('group').describe('Flow Group artifact discriminator.'),
}).describe('Final layout geometry and authored semantics for one recursive Flow Group.');

/** 校验不可见 Flow 布局容器及其递归子元素的布局结果 */
export const FlowLayoutArtifactSchema: ZodType<FlowLayoutArtifactSchemaOutput> = strictObject({
  ...flowArtifactScopeShape,
  kind: literal('layout').describe('Flow Layout artifact discriminator.'),
}).describe('Final layout geometry for one recursive invisible Flow Layout.');

const FlowStraightRouteArtifactSchema = strictObject({
  kind: literal(FlowRoutingKind.Straight).describe('Straight Flow route discriminator.'),
  points: array(PositionSchema).min(2).describe('Canonical Flow-local straight point chain.'),
});

const FlowOrthogonalRouteArtifactSchema = strictObject({
  kind: literal(FlowRoutingKind.Orthogonal).describe('Orthogonal Flow route discriminator.'),
  turnPosition: FlowOrthogonalRoutingSchema.shape.turnPosition,
  cornerRadius: NonNegativeNumberSchema.describe('Effective rounded-corner radius in user units.'),
  points: array(PositionSchema).min(2).describe('Canonical Flow-local orthogonal point chain.'),
});

const FlowPointRouteArtifactSchema = discriminatedUnion('kind', [
  FlowStraightRouteArtifactSchema,
  FlowOrthogonalRouteArtifactSchema,
  FlowOrthogonalRouteArtifactSchema.omit({ turnPosition: true }).extend({
    kind: literal(FlowRoutingKind.HorizontalThenVertical).describe(
      'Horizontal then vertical Flow route discriminator.',
    ),
  }),
  FlowOrthogonalRouteArtifactSchema.omit({ turnPosition: true }).extend({
    kind: literal(FlowRoutingKind.VerticalThenHorizontal).describe(
      'Vertical then horizontal Flow route discriminator.',
    ),
  }),
]).describe('Canonical renderer-neutral Flow edge route.');

const flowBendRouteShape = {
  kind: literal('bend'),
  points: tuple([PositionSchema, PositionSchema]).describe('Two reference endpoint centers in Flow-local coordinates.'),
};

/** 校验单条边的参考路由产物（仅包含当前路由种类对应的参数；边界裁剪与箭头缩短由 Core 执行） */
export const FlowRouteArtifactSchema = union([
  strictObject({
    kind: literal(FlowRoutingKind.Smooth),
    points: array(PositionSchema).min(3),
    tension: SmoothTensionSchema.unwrap(),
  }),
  strictObject({ kind: literal('curve'), points: tuple([PositionSchema, PositionSchema]), control: PositionSchema }),
  strictObject({
    kind: literal('cubic'),
    points: tuple([PositionSchema, PositionSchema]),
    control1: PositionSchema,
    control2: PositionSchema,
  }),
  FlowPointRouteArtifactSchema,
  strictObject({ ...flowBendRouteShape, bendDirection: zodEnum(BendDirection), bendAngle: BendAngleSchema.unwrap() }),
  strictObject({
    ...flowBendRouteShape,
    outAngle: BendOutAngleSchema.unwrap(),
    inAngle: BendInAngleSchema.unwrap(),
    looseness: BendLoosenessSchema.unwrap(),
  }),
]).describe(
  'Canonical reference route with exactly one active parameter family; boundary clipping and arrow shortening remain Core responsibilities.',
);

/** 校验边端点、Flow 局部坐标中的路由及可选标签预留区域 */
export const FlowEdgeArtifactSchema = strictObject({
  source: FlowEndpointTargetSchema.describe('Authored source Flow element identity.'),
  target: FlowEndpointTargetSchema.describe('Authored target Flow element identity.'),
  route: FlowRouteArtifactSchema.describe('Final edge route in Flow-local coordinates.'),
  labelReservation: LayoutArtifactRectSchema.optional().describe('Optional reserved label rectangle.'),
}).describe('Final renderer-neutral geometry for one authored Flow Edge.');

/** 校验统一局部坐标中的 Flow 几何结果及布局来源 */
export const FlowDiagramArtifactSchema = strictObject({
  layout: strictObject({
    definition: NonBlankStringSchema.describe('Flow Layout Definition that produced this geometry.'),
  }).describe('Layout provenance for this compile result.'),
  frame: FlowArtifactBoundsSchema.describe('Final Link frame geometry.'),
  regions: strictObject({
    title: FlowArtifactBoundsSchema.optional().describe('Title region when authored.'),
    description: FlowArtifactBoundsSchema.optional().describe('Description region when authored.'),
    drawing: FlowArtifactBoundsSchema.extend({
      origin: PositionSchema.describe(
        'Flow root origin in allocation-local coordinates; subtract from artifact controls for explicit authoring.',
      ),
    }).describe('Required Flow drawing region.'),
    legend: FlowArtifactBoundsSchema.optional().describe('Legend region when authored.'),
  }).describe('Only the Link regions present in this compile result.'),
  elements: array(FlowElementArtifactSchema).nonempty().describe('Recursive authored Flow element geometry.'),
  edges: array(FlowEdgeArtifactSchema).describe('Authored root edges in Source order.'),
}).describe('Renderer-neutral Flow Diagram artifact in one Flow-local coordinate system.');

/** 递归校验分组产物时的显式输出类型 */
type FlowGroupArtifactSchemaOutput = Readonly<{
  id: string;
  kind: 'group';
  bounds: ZodInfer<typeof LayoutArtifactRectSchema>;
  elements: Array<FlowElementArtifactSchemaOutput>;
}>;

type FlowLayoutArtifactSchemaOutput = Readonly<{
  id: string;
  kind: 'layout';
  bounds: ZodInfer<typeof LayoutArtifactRectSchema>;
  elements: Array<FlowElementArtifactSchemaOutput>;
}>;

/** Flow 产物树中递归元素的联合输出类型 */
type FlowElementArtifactSchemaOutput =
  | ZodInfer<typeof FlowLeafArtifactSchema>
  | FlowGroupArtifactSchemaOutput
  | FlowLayoutArtifactSchemaOutput;

/** Flow 外框或具名区域的分配边界与可见边界 */
export type FlowArtifactBounds = ZodInfer<typeof FlowArtifactBoundsSchema>;

/** 单个 Flow 节点的最终布局几何产物 */
export type FlowLeafArtifact = ZodInfer<typeof FlowLeafArtifactSchema>;

/** 单个递归 Flow 分组的最终布局几何产物 */
export type FlowGroupArtifact = ZodInfer<typeof FlowGroupArtifactSchema>;

/** 单个递归 Flow 布局容器的最终布局几何产物 */
export type FlowLayoutArtifact = ZodInfer<typeof FlowLayoutArtifactSchema>;

/** Flow 节点、分组与布局容器的几何产物联合 */
export type FlowElementArtifact = ZodInfer<typeof FlowElementArtifactSchema>;

/** 渲染器无关的 Flow 边规范路由产物 */
export type FlowRouteArtifact = ZodInfer<typeof FlowRouteArtifactSchema>;

/** 单条 Flow 边的最终几何产物（端点、路由与可选标签预留区） */
export type FlowEdgeArtifact = ZodInfer<typeof FlowEdgeArtifactSchema>;

/** 单次 Flow 流程图编译输出的渲染器无关布局产物 */
export type FlowDiagramArtifact = ZodInfer<typeof FlowDiagramArtifactSchema>;

/** Core 编译结果中携带 `FlowDiagramArtifact` 的类型化复合组件产物信封 */
export type FlowDiagramCompileArtifact = CompositeArtifact<
  typeof LINK_NAMESPACE,
  typeof LinkType.Flow,
  FlowDiagramArtifact
>;
