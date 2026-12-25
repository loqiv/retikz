import {
  AnchorRefSchema,
  ArrowStyleSchema,
  BendAngleSchema,
  BendDirection,
  BendInAngleSchema,
  BendLoosenessSchema,
  BendOutAngleSchema,
  GraphicElementOpacitySchema,
  hasNonBlankTextBlockContent,
  NodeLabelSchema,
  NodeLayoutSchema,
  NodeSchema,
  PathLabelSchema,
  PathStyleSchema,
  PositionSchema,
  ScopePropertiesSchema,
  Side,
  SmoothStepSchema,
  TextBlockSchema,
} from '@retikz/core';
import {
  NonBlankStringSchema,
  NonNegativeIntegerSchema,
  NonNegativeNumberSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import { LAYOUT_MAX_TRACKS_PER_AXIS } from '@retikz/layout';
import { SurfaceSchema } from '@retikz/standard/presentation';
import {
  array,
  boolean as zodBoolean,
  discriminatedUnion,
  enum as zodEnum,
  literal,
  never,
  record,
  strictObject,
  union,
} from 'zod';
import type { RefinementCtx, infer as ZodInfer } from 'zod';

import {
  GroupCaptionSchema,
  GroupCaptionTextSchema,
  LINK_NAMESPACE,
  LinkDefaultsSchema,
  LinkFrameSchema,
  LinkPresentationSchema,
  LinkType,
} from '../../_link';
import {
  FlowDirection,
  FlowEdgeDirection,
  FlowEndpointOverlap,
  FlowLayoutAlignment,
  FlowPlacementKind,
  FlowRoutingKind,
} from '../shared';

const hasOverrides = (value: object): boolean => Object.keys(value).length > 0;

const createOverridesRequiredMessage = (label: string) => ({
  message: `${label} must contain at least one override.`,
});

/** 校验 Flow Grid 布局中矩阵或映射形式的子项格位引用完整性与非重叠性 */
const refineFlowGridPlacements = (
  children: ReadonlySet<string>,
  placements: ZodInfer<typeof FlowGridPlacementsSchema>,
  context: RefinementCtx,
): void => {
  if (Array.isArray(placements)) {
    const placed = new Set<string>();

    for (const [row, cells] of placements.entries()) {
      for (const [column, child] of cells.entries()) {
        if (child === null) continue;
        if (!children.has(child)) {
          context.addIssue({
            code: 'custom',
            path: ['placements', row, column],
            message: 'Grid cell must reference a direct child.',
          });
        }

        if (placed.has(child)) {
          context.addIssue({
            code: 'custom',
            path: ['placements', row, column],
            message: 'Grid child must appear in exactly one cell.',
          });
        }

        placed.add(child);
      }
    }

    for (const child of children) {
      if (!placed.has(child)) {
        context.addIssue({
          code: 'custom',
          path: ['placements'],
          message: `Direct child '${child}' requires a Grid cell.`,
        });
      }
    }

    return;
  }

  const occupied = new Set<string>();

  for (const [child, cell] of Object.entries(placements)) {
    if (!children.has(child)) {
      context.addIssue({
        code: 'custom',
        path: ['placements', child],
        message: 'Grid cell must reference a direct child.',
      });
    }

    const coordinate = `${cell.row}:${cell.column}`;
    if (occupied.has(coordinate)) {
      context.addIssue({
        code: 'custom',
        path: ['placements', child],
        message: 'Grid cells must not overlap.',
      });
    }

    occupied.add(coordinate);
  }

  for (const child of children) {
    if (!Object.hasOwn(placements, child)) {
      context.addIssue({
        code: 'custom',
        path: ['placements', child],
        message: 'Every direct child requires a placement.',
      });
    }
  }
};

const FlowStraightRoutingSchema = strictObject({
  kind: literal(FlowRoutingKind.Straight).describe('Straight two-endpoint route intent.'),
});

/** Flow 正交路由配置 */
export const FlowOrthogonalRoutingSchema = strictObject({
  kind: literal(FlowRoutingKind.Orthogonal).describe('Axis-aligned route intent.'),
  turnPosition: literal([0.25, 0.5, 0.75])
    .optional()
    .describe(
      'Authored source-to-target gap fraction; inherits only orthogonal routing. Omission searches midpoint first, then quarter and three-quarter. Aligned endpoints stay straight; feedback uses the outer lane.',
    ),
  cornerRadius: NonNegativeNumberSchema.optional().describe(
    'Corner radius; omission inherits the ancestor axis-aligned routing or the selected layout Definition.',
  ),
});

const FlowHorizontalThenVerticalRoutingSchema = FlowOrthogonalRoutingSchema.omit({ turnPosition: true }).extend({
  kind: literal(FlowRoutingKind.HorizontalThenVertical).describe(
    'Horizontal then vertical single-elbow route; no obstacle avoidance.',
  ),
});

const FlowVerticalThenHorizontalRoutingSchema = FlowOrthogonalRoutingSchema.omit({ turnPosition: true }).extend({
  kind: literal(FlowRoutingKind.VerticalThenHorizontal).describe(
    'Vertical then horizontal single-elbow route; no obstacle avoidance.',
  ),
});

const FlowSymmetricBendRoutingSchema = strictObject({
  kind: literal(FlowRoutingKind.Bend).describe(
    'Regular bend routing alongside straight and axis-aligned routes. Prefer this over manual curve controls; omitted side and angle search up to six candidates (left/right at 30, 45, 60 degrees) after inheritance.',
  ),
  bendDirection: zodEnum(BendDirection)
    .optional()
    .describe('Explicit side relative to source-to-target; omission asks the layout to choose.'),
  bendAngle: BendAngleSchema.unwrap()
    .optional()
    .describe(
      'Symmetric bend angle in (-180, 180). Explicit or inherited values are fixed, including zero and negative values; omission searches 30, 45 and 60 degrees.',
    ),
});

const FlowTangentOutBendRoutingSchema = strictObject({
  kind: literal(FlowRoutingKind.Bend),
  outAngle: BendOutAngleSchema.unwrap(),
  inAngle: BendInAngleSchema.unwrap().optional(),
  looseness: BendLoosenessSchema.unwrap().optional(),
});

const FlowTangentInBendRoutingSchema = strictObject({
  kind: literal(FlowRoutingKind.Bend),
  inAngle: BendInAngleSchema.unwrap(),
  looseness: BendLoosenessSchema.unwrap().optional(),
});

/** Flow 作用域常规路由配置（弯曲、直线、正交） */
export const FlowScopeRoutingSchema = union([
  FlowSymmetricBendRoutingSchema,
  FlowTangentOutBendRoutingSchema,
  FlowTangentInBendRoutingSchema,
  FlowStraightRoutingSchema,
  FlowOrthogonalRoutingSchema,
  FlowHorizontalThenVerticalRoutingSchema,
  FlowVerticalThenHorizontalRoutingSchema,
]).describe('Provider-neutral Flow edge routing intent.');

/** Flow 边贝塞尔曲线路由配置 */
export const FlowBezierRoutingSchema = union([
  strictObject({ kind: literal(FlowRoutingKind.Curve) }),
  strictObject({
    kind: literal(FlowRoutingKind.Curve),
    control: PositionSchema.describe(
      'Explicit quadratic control in Flow root coordinates; subtract artifact drawing.origin when copying a control from an artifact.',
    ),
  }),
  strictObject({ kind: literal(FlowRoutingKind.Cubic), control1: never().optional(), control2: never().optional() }),
  strictObject({
    kind: literal(FlowRoutingKind.Cubic),
    control1: PositionSchema.describe(
      'Explicit source tangent control in Flow root coordinates; must accompany control2.',
    ),
    control2: PositionSchema.describe(
      'Explicit target tangent control in Flow root coordinates; must accompany control1.',
    ),
  }),
]).describe(
  'Prefer bend for simple routing. Omit all controls for bounded automatic Bezier avoidance; provide all controls for exact authoring.',
);

/** Flow 边穿点平滑曲线路由配置 */
export const FlowSmoothRoutingSchema = strictObject({
  kind: literal(FlowRoutingKind.Smooth),
  points: SmoothStepSchema.shape.points.describe(
    'Ordered intermediate Core Targets in Flow root coordinates; the edge target is appended automatically. Node references must belong to this Flow; Layout ids are not targets.',
  ),
  tension: SmoothStepSchema.shape.tension,
}).describe('Explicit through-point curve.');

/** Flow 边路由联合配置（常规、贝塞尔、平滑曲线） */
export const FlowRoutingSchema = union([
  ...FlowScopeRoutingSchema.options,
  ...FlowBezierRoutingSchema.options,
  FlowSmoothRoutingSchema,
]);

const FlowLayoutIntentBaseSchema = strictObject({
  direction: zodEnum(FlowDirection).optional().describe('Primary direction for this Flow layout scope.'),
  nodeGap: NonNegativeNumberSchema.optional().describe('Minimum gap between peers in the same rank.'),
  rankGap: NonNegativeNumberSchema.optional().describe('Minimum gap between adjacent ranks.'),
});

/** Flow 布局方向与间距配置 */
export const FlowLayoutIntentSchema = FlowLayoutIntentBaseSchema.refine(
  hasOverrides,
  createOverridesRequiredMessage('Flow layout intent'),
).describe('Non-empty provider-neutral layout overrides for one Flow scope.');

const FlowNodeStyleFieldsSchema = NodeSchema.shape.style.unwrap().pick({
  color: true,
  textColor: true,
  fill: true,
  stroke: true,
  strokeWidth: true,
  opacity: true,
  shadow: true,
  blendMode: true,
  dashed: true,
  dotted: true,
  dashPattern: true,
  dashOffset: true,
  font: true,
});

const FlowNodeLayoutFieldsSchema = NodeLayoutSchema.pick({
  textAlign: true,
  lineHeight: true,
  maxTextWidth: true,
  width: true,
  minimumSize: true,
  padding: true,
  margin: true,
});

/** Flow 节点外观样式配置 */
export const FlowNodeStyleSchema = FlowNodeStyleFieldsSchema.refine(
  hasOverrides,
  createOverridesRequiredMessage('Flow Node style'),
).describe('Non-empty Core-compatible visual overrides for one Flow Node.');

/** Flow 节点尺寸与文本排版配置 */
export const FlowNodeLayoutSchema = FlowNodeLayoutFieldsSchema.refine(
  hasOverrides,
  createOverridesRequiredMessage('Flow Node layout'),
).describe('Non-empty size, padding, collision-margin, and text-layout overrides for one Flow Node.');

/** Flow 边路径样式配置 */
export const FlowEdgeStyleSchema = strictObject({
  ...PathStyleSchema.shape,
})
  .refine(hasOverrides, createOverridesRequiredMessage('Flow Edge style'))
  .describe('Non-empty Core Path style overrides for one Flow Edge.');

/** Flow 边箭头端标或隐藏配置 */
export const FlowEdgeMarkerSchema = union([ArrowStyleSchema, literal(false)]).describe(
  'Explicit Core arrow marker style, or false to suppress the default marker.',
);

/** Flow 边方向语义 */
export const FlowEdgeDirectionSchema = zodEnum(FlowEdgeDirection).describe('Flow edge direction semantics.');

/** Flow 布局间距默认配置 */
export const FlowDefaultsLayoutSchema = FlowLayoutIntentBaseSchema.pick({ nodeGap: true, rankGap: true }).describe(
  'Sparse Flow layout spacing defaults without direction or routing.',
);

/** Flow 节点默认配置 */
export const FlowDefaultsNodeSchema = strictObject({
  shape: NodeSchema.shape.shape,
  cornerRadius: NodeSchema.shape.cornerRadius,
  style: FlowNodeStyleFieldsSchema.optional().describe('Sparse Flow Node style defaults.'),
  layout: FlowNodeLayoutFieldsSchema.optional().describe('Sparse Flow Node layout defaults.'),
}).describe('Sparse Flow Node defaults using the formal Flow Node shape, style, and layout paths.');

/** Flow 分组标题文本默认配置 */
export const FlowDefaultsGroupCaptionTextSchema = GroupCaptionTextSchema.omit({ text: true }).describe(
  'Sparse Group caption text formatting defaults without content.',
);

/** Flow 分组标题区默认配置 */
export const FlowDefaultsGroupCaptionSchema = strictObject({
  side: GroupCaptionSchema.shape.side,
  direction: GroupCaptionSchema.shape.direction,
  itemGap: GroupCaptionSchema.shape.itemGap,
  bodyGap: GroupCaptionSchema.shape.bodyGap,
  title: FlowDefaultsGroupCaptionTextSchema.optional().describe('Optional Group caption title defaults.'),
  description: FlowDefaultsGroupCaptionTextSchema.optional().describe('Optional Group caption description defaults.'),
}).describe('Sparse Flow Group caption defaults without content.');

/** Flow 分组默认配置 */
export const FlowDefaultsGroupSchema = strictObject({
  padding: SurfaceSchema.shape.padding.unwrap().optional().describe('Default Group Surface padding.'),
  background: SurfaceSchema.shape.background.describe('Default Group Surface background.'),
  border: SurfaceSchema.shape.border.describe('Default Group Surface border.'),
  cornerRadius: SurfaceSchema.shape.cornerRadius.unwrap().optional().describe('Default Group Surface corner radius.'),
  caption: FlowDefaultsGroupCaptionSchema.optional().describe('Optional Group caption arrangement and text defaults.'),
}).describe('Sparse Flow Group defaults without overflow or layout strategy.');

/** Flow 同侧边端点重叠策略 */
export const FlowEndpointOverlapSchema = zodEnum(FlowEndpointOverlap)
  .describe(
    'allow permits coincident connection points; separate gives this endpoint its own equally spaced side slot.',
  )
  .default('allow');

/** Flow 边端点默认配置 */
export const FlowEndpointDefaultsSchema = strictObject({ overlap: FlowEndpointOverlapSchema.unwrap().optional() });

/** Flow 边端点定位目标 */
export const FlowEndpointTargetSchema = strictObject({
  id: NonBlankStringSchema.describe('Referenced Node or Group id.'),
  anchor: AnchorRefSchema.optional().describe('Resolved Core anchor; omission retains natural boundary clipping.'),
});

/** Flow 边端点目标与连接约束 */
export const FlowEndpointSchema = union([
  NonBlankStringSchema,
  strictObject({
    id: NonBlankStringSchema,
    anchor: never().optional(),
    side: zodEnum(Side)
      .optional()
      .describe(
        'Constrain the connection to this side; fraction remains automatic. Usually omit. Mutually exclusive with anchor.',
      ),
    overlap: FlowEndpointOverlapSchema.unwrap().optional(),
  }),
  strictObject({
    id: NonBlankStringSchema,
    side: never().optional(),
    anchor: AnchorRefSchema.describe(
      'Exact Core anchor. Last resort for precise positioning; never moved by automatic separation. Mutually exclusive with side.',
    ),
    overlap: FlowEndpointOverlapSchema.unwrap().optional(),
  }),
]);

/** Flow 边默认配置 */
export const FlowDefaultsEdgeSchema = strictObject({
  direction: FlowEdgeDirectionSchema.optional(),
  style: PathStyleSchema.optional(),
  sourceMarker: FlowEdgeMarkerSchema.optional(),
  targetMarker: FlowEdgeMarkerSchema.optional(),
  labelTextForeground: NodeSchema.shape.style.unwrap().shape.textColor,
  labelFont: NodeSchema.shape.style.unwrap().shape.font,
  labelOpacity: GraphicElementOpacitySchema.shape.opacity,
  source: FlowEndpointDefaultsSchema.optional(),
  target: FlowEndpointDefaultsSchema.optional(),
}).describe('Sparse Flow Edge defaults using Core-compatible path, marker, label, and endpoint fields.');

/** Flow 全局默认配置（布局、节点、分组、边） */
export const FlowDefaultsSchema = strictObject({
  layout: FlowDefaultsLayoutSchema.optional().describe('Optional Flow layout spacing defaults.'),
  node: FlowDefaultsNodeSchema.optional().describe('Optional Flow Node defaults.'),
  group: FlowDefaultsGroupSchema.optional().describe('Optional Flow Group defaults.'),
  edge: FlowDefaultsEdgeSchema.optional().describe('Optional Flow Edge defaults.'),
}).describe('Sparse Flow defaults using the formal Flow Source paths.');

const FlowNodeTextSchema = TextBlockSchema.refine(hasNonBlankTextBlockContent, {
  message: 'Flow Node text must contain at least one non-whitespace text or TeX segment.',
});

const FlowEdgeLabelTextSchema = TextBlockSchema.refine(hasNonBlankTextBlockContent, {
  message: 'Flow Edge label must contain at least one non-whitespace text or TeX segment.',
});

const FlowEdgeLabelSchema = union([FlowEdgeLabelTextSchema, PathLabelSchema.extend({ text: FlowEdgeLabelTextSchema })]);

/** Flow 节点配置 */
export const FlowNodeSchema = strictObject({
  id: NonBlankStringSchema.describe('Flow-wide authored Node identity.'),
  text: FlowNodeTextSchema.describe('Required Core TextBlock with at least one non-whitespace text or TeX segment.'),
  shape: NodeSchema.shape.shape.describe('Optional Core node shape; defaults to rectangle.'),
  boundary: NodeSchema.shape.boundary,
  cornerRadius: NodeSchema.shape.cornerRadius.describe('Optional corner radius; rectangle defaults to 6.'),
  labels: array(NodeLabelSchema).optional().describe('Optional outside Core Node labels.'),
  rank: NonNegativeIntegerSchema.optional().describe('Optional rank constraint within the nearest Flow scope.'),
  style: FlowNodeStyleSchema.optional().describe('Node-local visual overrides.'),
  layout: FlowNodeLayoutSchema.optional().describe('Node-local size, padding, margin, and text-layout overrides.'),
  meta: NodeSchema.shape.meta,
}).describe('LLM-friendly Flow Node lowered directly to one Core Node.');

/** Flow 可见分组容器配置 */
export const FlowGroupSchema = strictObject({
  ...ScopePropertiesSchema.omit({
    transforms: true,
    position: true,
    localNamespace: true,
  }).shape,
  id: NonBlankStringSchema.describe('Flow-wide authored Group identity.'),
  caption: GroupCaptionSchema.optional().describe('Structured caption placed inside the Group Surface.'),
  labels: array(NodeLabelSchema)
    .nonempty()
    .optional()
    .describe('Non-empty Core Node labels attached to the Group boundary.'),
  padding: SurfaceSchema.shape.padding
    .unwrap()
    .optional()
    .describe('Spacing around the caption and body; defaults to 10.'),
  background: SurfaceSchema.shape.background.describe('Explicit shell background override.'),
  border: SurfaceSchema.shape.border.describe('Explicit shell border override.'),
  cornerRadius: SurfaceSchema.shape.cornerRadius.unwrap().optional().describe('Shell corner radius.'),
  overflow: SurfaceSchema.shape.overflow
    .unwrap()
    .optional()
    .describe('Surface content overflow; does not clip boundary labels.'),
  rank: NonNegativeIntegerSchema.optional().describe('Optional rank constraint within the nearest Flow scope.'),
  layout: FlowLayoutIntentSchema.optional().describe('Layout overrides for this Group contents.'),
  routing: FlowScopeRoutingSchema.optional().describe('Routing default for Edges in this Group scope.'),
  children: array(NonBlankStringSchema).nonempty().describe('Non-empty ordered direct child identity references.'),
}).describe('Visible Flow Group combining Standard Surface, caption, boundary labels, Scope, and automatic layout.');

const FlowLayoutBaseSchema = strictObject({
  id: NonBlankStringSchema.describe('Flow-wide authored Layout identity.'),
  excludeFromBounds: array(NonBlankStringSchema)
    .optional()
    .describe('Direct child ids excluded from this Layout bounds, without removing their local placement or drawing.'),
  rank: NonNegativeIntegerSchema.optional().describe('Optional rank constraint within the parent Flow scope.'),
  itemWidth: PositiveNumberSchema.or(literal('match-largest'))
    .optional()
    .describe(
      'Optional direct Node visible-width strategy. Numeric values are fixed widths; match-largest uses this Layout scope natural maximum.',
    ),
  children: array(NonBlankStringSchema).nonempty().describe('Non-empty ordered direct child identity references.'),
});

const FlowLinearLayoutFieldsSchema = strictObject({
  containerHeight: literal('match-largest')
    .optional()
    .describe(
      'Equalize direct Group shell heights to their natural maximum in a left/right linear Layout. Shares spare height between children of a single vertical linear content layout while preserving Node sizes.',
    ),
  containerWidth: literal('match-largest')
    .optional()
    .describe(
      'Equalize direct horizontal Layout or single-row Group widths to their natural maximum in an up/down linear Layout.',
    ),
  kind: literal(FlowPlacementKind.Linear).describe('One-dimensional placement discriminator.'),
  ...FlowLayoutBaseSchema.shape,
  itemWidth: PositiveNumberSchema.or(literal(['match-largest', 'fill']))
    .optional()
    .describe(
      'Direct Node visible-width strategy: a number fixes width, match-largest equalizes natural widths, and fill shares positive free width over non-fixed Nodes in a horizontal row receiving containerWidth allocation.',
    ),
  direction: zodEnum(FlowDirection).describe('Required authored direction for direct children placement.'),
  gap: NonNegativeNumberSchema.optional().describe('Optional gap between direct children in user units.'),
  align: zodEnum(FlowLayoutAlignment)
    .optional()
    .describe('Optional cross-axis alignment; omission resolves to center.'),
}).describe('Invisible Flow Layout with author-controlled one-dimensional placement.');

const FlowLinearLayoutSchema = discriminatedUnion('direction', [
  FlowLinearLayoutFieldsSchema.extend({ direction: literal(['left', 'right']), containerWidth: never().optional() }),
  FlowLinearLayoutFieldsSchema.extend({
    direction: literal(['up', 'down']),
    containerHeight: never().optional(),
    itemWidth: PositiveNumberSchema.or(literal('match-largest')).optional(),
  }),
]);

const FlowGridPlacementSchema = strictObject({
  row: NonNegativeIntegerSchema.max(LAYOUT_MAX_TRACKS_PER_AXIS - 1).describe('Zero-based physical row index.'),
  column: NonNegativeIntegerSchema.max(LAYOUT_MAX_TRACKS_PER_AXIS - 1).describe('Zero-based physical column index.'),
});

const FlowGridPlacementMatrixSchema = array(array(NonBlankStringSchema.nullable()).max(LAYOUT_MAX_TRACKS_PER_AXIS))
  .max(LAYOUT_MAX_TRACKS_PER_AXIS)
  .describe(
    'Physical Grid rows. Each non-null cell references one direct child; row and column indices derive from array positions.',
  );

const FlowGridPlacementsSchema = FlowGridPlacementMatrixSchema.or(
  record(NonBlankStringSchema, FlowGridPlacementSchema).describe(
    'Direct-child Grid cells keyed by authored identity with explicit zero-based row and column indices.',
  ),
);

const FlowGridLayoutSchema = strictObject({
  kind: literal(FlowPlacementKind.Grid).describe('Shared row and column placement discriminator.'),
  ...FlowLayoutBaseSchema.shape,
  gap: NonNegativeNumberSchema.or(
    strictObject({
      row: NonNegativeNumberSchema.describe('Minimum row track gap.'),
      column: NonNegativeNumberSchema.describe('Minimum column track gap.'),
    }),
  )
    .optional()
    .describe(
      'Grid track gaps. A number applies to both axes; omission uses inherited nodeGap or physical-axis defaults.',
    ),
  reserveLabelSpace: zodBoolean()
    .optional()
    .describe('Whether measured edge labels expand their matching Grid track gap. Omission enables reservation.'),
  placements: FlowGridPlacementsSchema.describe(
    'Grid positions as a recommended row-major matrix or an id-keyed row and column mapping.',
  ),
});

/** Flow 不可见布局容器配置（线性或网格） */
export const FlowLayoutSchema = discriminatedUnion('kind', [FlowLinearLayoutSchema, FlowGridLayoutSchema])
  .superRefine((layout, context) => {
    const excluded = new Set<string>();

    for (const [index, id] of (layout.excludeFromBounds ?? []).entries()) {
      if (excluded.has(id) || !layout.children.includes(id)) {
        context.addIssue({
          code: 'custom',
          path: ['excludeFromBounds', index],
          message: 'Excluded ids must be unique direct children.',
        });
      }

      excluded.add(id);
    }

    if (layout.children.every(id => excluded.has(id))) {
      context.addIssue({
        code: 'custom',
        path: ['excludeFromBounds'],
        message: 'At least one direct child must contribute to Layout bounds.',
      });
    }

    if (layout.kind === FlowPlacementKind.Grid) {
      refineFlowGridPlacements(new Set(layout.children), layout.placements, context);
    }
  })
  .describe('Invisible Flow Layout with explicit linear or grid placement.');

/** Flow 边连接配置 */
export const FlowEdgeSchema = strictObject({
  source: FlowEndpointSchema.describe('Source Node or Group with optional connection constraints.'),
  target: FlowEndpointSchema.describe('Target Node or Group with optional connection constraints.'),
  label: FlowEdgeLabelSchema.optional().describe(
    'Optional compact Core TextBlock or complete PathLabel; full objects preserve Core geometry and appearance.',
  ),
  direction: FlowEdgeDirectionSchema.optional().describe('Optional edge direction; defaults to forward.'),
  style: FlowEdgeStyleSchema.optional().describe('Edge-local Core path style overrides.'),
  sourceMarker: FlowEdgeMarkerSchema.optional().describe('Source arrow marker override or false to hide.'),
  targetMarker: FlowEdgeMarkerSchema.optional().describe('Target arrow marker override or false to hide.'),
  labelTextForeground: NodeSchema.shape.style.unwrap().shape.textColor.describe('Edge label text color.'),
  labelFont: NodeSchema.shape.style.unwrap().shape.font.describe('Edge label font.'),
  labelOpacity: GraphicElementOpacitySchema.shape.opacity.describe('Edge label opacity.'),
  routing: FlowRoutingSchema.optional().describe('Edge-local routing override.'),
}).describe('Ordered root Flow Edge between authored element identities.');

/** Flow 流程图根配置 */
export const FlowDiagramSchema = strictObject({
  type: literal(LinkType.Flow).describe('Flow Diagram Source discriminator.'),
  namespace: literal(LINK_NAMESPACE).describe('Link semantic element namespace.'),
  ...ScopePropertiesSchema.shape,
  presentation: LinkPresentationSchema.optional().describe('Optional complete Link Presentation.'),
  frame: LinkFrameSchema.optional().describe('Optional Link Frame overrides.'),
  defaultLink: LinkDefaultsSchema.optional().describe('Optional Link Source defaults.'),
  defaultFlow: FlowDefaultsSchema.optional().describe('Optional Flow Source defaults.'),
  layout: FlowLayoutIntentSchema.optional().describe('Root Flow layout overrides.'),
  routing: FlowScopeRoutingSchema.optional().describe('Root Flow edge routing default.'),
  nodes: array(FlowNodeSchema).nonempty().describe('Non-empty flat Flow Node declaration catalog.'),
  groups: array(FlowGroupSchema)
    .default([])
    .describe('Flat Flow Group declaration catalog; defaults to an empty array.'),
  layouts: array(FlowLayoutSchema)
    .default([])
    .describe('Flat Flow Layout declaration catalog; defaults to an empty array.'),
  edges: array(FlowEdgeSchema).nonempty().optional().describe('Optional non-empty root edge collection.'),
  children: array(NonBlankStringSchema)
    .nonempty()
    .describe('Non-empty ordered direct child references of the Flow root.'),
}).describe('LLM-first Flow Diagram Source without derived geometry.');
