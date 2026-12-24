import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer, RefinementCtx } from 'zod';
import { array, discriminatedUnion, literal, number, strictObject } from 'zod';

import { PlotCoordinateOperationSchema } from '../coordinate';
import {
  CoordinateArrangementKind,
  CoordinateViewPlacementKind,
  ViewResolveSchema,
  ViewSpacingSchema,
} from './_shared';
import { FacetArrangementSchema } from './facet';
import { refineTrackArrangement, TrackArrangementSchema } from './tracks';

/** 校验显式坐标视图标识唯一性、叠放目标引用及叠放环路 */
const refineCoordinateViews = (
  views: ReadonlyArray<ZodInfer<typeof CoordinateViewSchema>>,
  ctx: RefinementCtx,
): Set<string> => {
  const ids = new Set<string>();

  for (let index = 0; index < views.length; index += 1) {
    const view = views[index];
    if (ids.has(view.id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['views', index, 'id'],
        message: `duplicate coordinate view id "${view.id}"`,
      });
    }

    ids.add(view.id);
  }

  for (let index = 0; index < views.length; index += 1) {
    const view = views[index];
    if (view.placement?.kind === CoordinateViewPlacementKind.Overlay && !ids.has(view.placement.target)) {
      ctx.addIssue({
        code: 'custom',
        path: ['views', index, 'placement', 'target'],
        message: `overlay target "${view.placement.target}" does not reference a registered coordinate view`,
      });
    }

    if (view.placement?.kind === CoordinateViewPlacementKind.Overlay && view.placement.target === view.id) {
      ctx.addIssue({
        code: 'custom',
        path: ['views', index, 'placement', 'target'],
        message: `overlay target "${view.placement.target}" cannot reference the same coordinate view`,
      });
    }
  }

  const overlayTargetOf = new Map(
    views.flatMap(view =>
      view.placement?.kind === CoordinateViewPlacementKind.Overlay ? [[view.id, view.placement.target] as const] : [],
    ),
  );

  for (const view of views) {
    const visiting = new Set<string>();
    let current: string | undefined = view.id;

    while (current !== undefined) {
      if (visiting.has(current)) {
        const index = views.findIndex(candidate => candidate.id === view.id);
        ctx.addIssue({
          code: 'custom',
          path: ['views', index, 'placement'],
          message: `overlay placement cycle detected at coordinate view "${current}"`,
        });
        break;
      }

      visiting.add(current);
      current = overlayTargetOf.get(current);
    }
  }

  return ids;
};

type CoordinateArrangementRefinementInput = Readonly<{
  arrangements: ReadonlyArray<ZodInfer<typeof CoordinateArrangementSchema>>;
  explicitViews: ReadonlyArray<ZodInfer<typeof CoordinateViewSchema>>;
  explicitViewIds: ReadonlySet<string>;
  registeredViewIds: Set<string>;
  viewResolve: ZodInfer<typeof ViewResolveSchema> | undefined;
}>;

/** 校验分面与共享轨道排列标识、模板引用与衍生视图冲突 */
const refineCoordinateArrangements = (
  {
    arrangements,
    explicitViews,
    explicitViewIds,
    registeredViewIds,
    viewResolve,
  }: CoordinateArrangementRefinementInput,
  ctx: RefinementCtx,
): void => {
  const arrangementIds = new Set<string>();
  const arrangementKinds = new Set(arrangements.map(arrangement => arrangement.kind));
  if (arrangementKinds.has(CoordinateArrangementKind.Facet) && arrangementKinds.has(CoordinateArrangementKind.Tracks)) {
    ctx.addIssue({
      code: 'custom',
      path: ['arrangements'],
      message: 'view cannot mix facet and track arrangements in the same plot',
    });
  }

  const facetArrangements = arrangements.filter(arrangement => arrangement.kind === CoordinateArrangementKind.Facet);
  if (facetArrangements.length > 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['arrangements'],
      message: 'view supports at most one facet arrangement in the same plot',
    });
  } else if (facetArrangements.length === 1) {
    const facetViewId = facetArrangements[0].view;
    explicitViews.forEach((view, index) => {
      if (view.id !== facetViewId) {
        ctx.addIssue({
          code: 'custom',
          path: ['views', index, 'id'],
          message: `facet plot cannot register unused non-facet coordinate view "${view.id}"`,
        });
      }
    });
  }

  arrangements.forEach((arrangement, arrangementIndex) => {
    if (arrangementIds.has(arrangement.id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['arrangements', arrangementIndex, 'id'],
        message: `duplicate arrangement id "${arrangement.id}"`,
      });
    }

    arrangementIds.add(arrangement.id);
    if (explicitViewIds.has(arrangement.id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['arrangements', arrangementIndex, 'id'],
        message: `arrangement id "${arrangement.id}" conflicts with a registered coordinate view id`,
      });
    }

    if (arrangement.kind === CoordinateArrangementKind.Facet && !explicitViewIds.has(arrangement.view)) {
      ctx.addIssue({
        code: 'custom',
        path: ['arrangements', arrangementIndex, 'view'],
        message: `facet view "${arrangement.view}" does not reference a registered coordinate view`,
      });
    }

    if (arrangement.kind === CoordinateArrangementKind.Tracks) {
      refineTrackArrangement(arrangement, arrangementIndex, registeredViewIds, ctx, viewResolve);
    }
  });
};

const CoordinateViewRootPlacementSchema = strictObject({
  kind: literal(CoordinateViewPlacementKind.Root).describe('Placement kind: this view occupies the root plot area'),
}).describe('Root coordinate view placement');

const CoordinateViewSlotPlacementSchema = strictObject({
  kind: literal(CoordinateViewPlacementKind.Slot).describe(
    'Placement kind: this view occupies a named arrangement slot',
  ),
  arrangement: NonBlankStringSchema.describe('Arrangement id that owns this slot'),
  slot: NonBlankStringSchema.describe('Slot key this view occupies inside the arrangement'),
}).describe('Arrangement slot coordinate view placement');

const CoordinateViewOverlayPlacementSchema = strictObject({
  kind: literal(CoordinateViewPlacementKind.Overlay).describe(
    'Placement kind: this view overlays another coordinate view',
  ),
  target: NonBlankStringSchema.describe('Target coordinate view id this view overlays'),
  zIndex: number()
    .optional()
    .describe('Relative mark-layer z-order hint inside the shared overlay panel; omit to use view declaration order'),
}).describe('Overlay coordinate view placement');

/** 校验坐标视图的放置种类与对应载荷 */
export const CoordinateViewPlacementSchema = discriminatedUnion('kind', [
  CoordinateViewRootPlacementSchema,
  CoordinateViewSlotPlacementSchema,
  CoordinateViewOverlayPlacementSchema,
]).describe('Coordinate view placement kind and payload');

/** 坐标视图在多视图结构中的放置配置 */
export type IRPlotCoordinateViewPlacement = ZodInfer<typeof CoordinateViewPlacementSchema>;

/** 校验多视图结构内注册的坐标视图与放置方式 */
export const CoordinateViewSchema = strictObject({
  id: NonBlankStringSchema.describe('Stable coordinate view id referenced by marks and axis guides'),
  coordinate: PlotCoordinateOperationSchema.describe('Coordinate operation owned by this view'),
  placement: CoordinateViewPlacementSchema.optional().describe(
    'Optional placement of this coordinate view in the plot view registry; omit means root placement during normalization',
  ),
}).describe('Coordinate view registered inside a plot view registry');

/** 校验分面或共享轨道两类坐标排列生成配置 */
export const CoordinateArrangementSchema = discriminatedUnion('kind', [
  FacetArrangementSchema,
  TrackArrangementSchema,
]).describe('Coordinate arrangement generator for facets or shared tracks');

/** 校验供标记与坐标轴共同使用的坐标视图注册集合与排列 */
export const PlotViewSchema = strictObject({
  defaultView: NonBlankStringSchema.describe('Coordinate view id used when a mark or axis guide omits coordinateView'),
  views: array(CoordinateViewSchema)
    .optional()
    .describe('Explicit coordinate views registered by this IRPlot; ids must be unique'),
  arrangements: array(CoordinateArrangementSchema)
    .optional()
    .describe('Facet and shared-track arrangements that derive additional coordinate views'),
  spacing: ViewSpacingSchema.optional().describe('View-level spacing configuration'),
  resolve: ViewResolveSchema.optional().describe('View-level scale, axis, and grid resolution policy'),
})
  .superRefine((viewRegistry, ctx) => {
    const explicitViewIds = refineCoordinateViews(viewRegistry.views ?? [], ctx);
    const registeredViewIds = new Set(explicitViewIds);

    if (viewRegistry.arrangements !== undefined) {
      refineCoordinateArrangements(
        {
          arrangements: viewRegistry.arrangements,
          explicitViews: viewRegistry.views ?? [],
          explicitViewIds,
          registeredViewIds,
          viewResolve: viewRegistry.resolve,
        },
        ctx,
      );
    }

    viewRegistry.views?.forEach((view, index) => {
      const placement = view.placement;
      if (placement?.kind !== CoordinateViewPlacementKind.Slot) return;
      const owner = viewRegistry.arrangements?.find(item => item.id === placement.arrangement);
      if (owner?.kind !== CoordinateArrangementKind.Tracks || !owner.tracks.some(track => track.id === placement.slot))
        ctx.addIssue({
          code: 'custom',
          path: ['views', index, 'placement', 'slot'],
          message: `unknown slot "${placement.slot}" in arrangement "${placement.arrangement}"`,
        });
    });

    if (registeredViewIds.size === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['views'],
        message: 'view requires at least one explicit or arrangement-derived coordinate view',
      });
    }

    if (!registeredViewIds.has(viewRegistry.defaultView)) {
      ctx.addIssue({
        code: 'custom',
        path: ['defaultView'],
        message: `defaultView "${viewRegistry.defaultView}" does not reference a registered coordinate view`,
      });
    }
  })
  .describe('Plot-level coordinate view registry used by marks and axis guides');
