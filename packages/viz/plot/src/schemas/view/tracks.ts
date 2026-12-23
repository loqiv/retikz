import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, NormalizedFractionSchema } from '@retikz/foundation';
import type { infer as ZodInfer, RefinementCtx } from 'zod';
import { array, enum as zodEnum, literal, number, strictObject } from 'zod';

import { resolveTrackViewId } from '../../shared';
import { PlotCoordinateOperationSchema } from '../coordinate';
import { CoordinateArrangementKind, ViewResolveSchema, ViewSpacingSchema } from './_shared';

/** 轨道组合结构的 frame 共享模式 */
export const ScaffoldFrameMode = {
  /** 共享基础组合结构 frame 和 bounding box */
  Shared: 'shared',
  /** 复用轨道组合结构注册表，但每个轨道独立解析 frame */
  Independent: 'independent',
} as const;

/** 轨道组合结构的 frame 共享模式取值 */
export type ScaffoldFrameMode = ValueOf<typeof ScaffoldFrameMode>;

const ScaffoldTrackBandSchema = strictObject({
  role: NonBlankStringSchema.describe('Coordinate role localized into this track band'),
  start: NormalizedFractionSchema.describe('Track band start fraction in arrangement-local coordinates'),
  end: NormalizedFractionSchema.describe('Track band end fraction in arrangement-local coordinates'),
}).describe('Fractional role band occupied by one track arrangement lane');

/** 校验共享轨道排列中的单条轨道定义 */
export const TrackArrangementTrackSchema = strictObject({
  id: NonBlankStringSchema.describe('Stable track id within its track arrangement'),
  view: NonBlankStringSchema.optional().describe('Explicit coordinate view id for this track; omit to derive one'),
  band: ScaffoldTrackBandSchema.describe('Local role band assigned to this track'),
  order: number().optional().describe('Optional track ordering hint; omit to use declaration order'),
  coordinate: PlotCoordinateOperationSchema.optional().describe('Coordinate override for this track view'),
}).describe('Track registered under a shared track arrangement');

const refineTrackArrangementLocal = (
  arrangement: {
    id: string;
    sharedRoles: ReadonlyArray<string>;
    frame?: ScaffoldFrameMode;
    tracks: ReadonlyArray<{ id: string; band: { role: string; start: number; end: number } }>;
    resolve?: ZodInfer<typeof ViewResolveSchema>;
  },
  ctx: RefinementCtx,
  pathPrefix: ReadonlyArray<string | number> = [],
): void => {
  if (arrangement.sharedRoles.length === 0 && arrangement.frame === ScaffoldFrameMode.Independent) {
    ctx.addIssue({
      code: 'custom',
      path: [...pathPrefix, 'sharedRoles'],
      message: `tracks arrangement "${arrangement.id}" with independent frame must declare at least one shared role`,
    });
  }

  for (const role of arrangement.sharedRoles) {
    if (arrangement.resolve?.scale?.[role] === 'independent') {
      ctx.addIssue({
        code: 'custom',
        path: [...pathPrefix, 'resolve', 'scale', role],
        message: `tracks arrangement "${arrangement.id}" cannot mark shared role "${role}" as independent in resolve.scale`,
      });
    }
  }

  const trackIds = new Set<string>();
  const localViewIds = new Set<string>();
  const tracksByRole = new Map<string, Array<(typeof arrangement.tracks)[number]>>();
  arrangement.tracks.forEach((track, trackIndex) => {
    if (trackIds.has(track.id)) {
      ctx.addIssue({
        code: 'custom',
        path: [...pathPrefix, 'tracks', trackIndex, 'id'],
        message: `duplicate track id "${track.id}" in arrangement "${arrangement.id}"`,
      });
    }

    trackIds.add(track.id);
    const trackView = resolveTrackViewId(arrangement, track);
    if (localViewIds.has(trackView)) {
      ctx.addIssue({
        code: 'custom',
        path: [...pathPrefix, 'tracks', trackIndex, 'view'],
        message: `track view id "${trackView}" conflicts with another track in arrangement "${arrangement.id}"`,
      });
    }
    localViewIds.add(trackView);

    if (track.band.start >= track.band.end) {
      ctx.addIssue({
        code: 'custom',
        path: [...pathPrefix, 'tracks', trackIndex, 'band'],
        message: `track "${track.id}" band start must be less than end`,
      });
    }

    if (arrangement.sharedRoles.includes(track.band.role)) {
      ctx.addIssue({
        code: 'custom',
        path: [...pathPrefix, 'tracks', trackIndex, 'band', 'role'],
        message: `track "${track.id}" band role "${track.band.role}" must not appear in sharedRoles`,
      });
    }

    const roleTracks = tracksByRole.get(track.band.role) ?? [];
    roleTracks.push(track);
    tracksByRole.set(track.band.role, roleTracks);
  });

  for (const [role, tracks] of tracksByRole) {
    const sorted = [...tracks].sort((a, b) => a.band.start - b.band.start || a.band.end - b.band.end);

    for (let trackIndex = 1; trackIndex < sorted.length; trackIndex += 1) {
      const previous = sorted[trackIndex - 1];
      const current = sorted[trackIndex];
      if (current.band.start < previous.band.end) {
        ctx.addIssue({
          code: 'custom',
          path: [...pathPrefix, 'tracks'],
          message: `tracks "${previous.id}" and "${current.id}" overlap on band role "${role}"`,
        });
      }
    }
  }
};

/** 校验为共享轨道派生坐标视图的排列配置 */
export const TrackArrangementSchema = strictObject({
  kind: literal(CoordinateArrangementKind.Tracks).describe('Arrangement discriminator: shared coordinate tracks'),
  id: NonBlankStringSchema.describe('Stable track arrangement id used to derive track view ids and provenance'),
  coordinate: PlotCoordinateOperationSchema.describe('Base coordinate operation owned by this track arrangement'),
  sharedRoles: array(NonBlankStringSchema).describe(
    'Coordinate roles whose scale domain and range are shared across tracks',
  ),
  frame: zodEnum(ScaffoldFrameMode)
    .optional()
    .describe('Frame sharing mode for track views; omit to share the track arrangement frame'),
  tracks: array(TrackArrangementTrackSchema).min(1).describe('Tracks mounted in this arrangement'),
  resolve: ViewResolveSchema.optional().describe('Track-local scale, axis, and grid resolution policy'),
  spacing: ViewSpacingSchema.optional().describe('Track-local spacing override'),
  viewIdTemplate: NonBlankStringSchema.optional().describe(
    'Track view id template supporting {arrangement} and {track} placeholders',
  ),
})
  .superRefine((arrangement, ctx) => refineTrackArrangementLocal(arrangement, ctx))
  .describe('Shared track arrangement that derives coordinate views for tracks');

/** 校验共享轨道排列与视图注册表间的视图标识冲突及继承的 scale 策略一致性 */
export const refineTrackArrangement = (
  arrangement: ZodInfer<typeof TrackArrangementSchema>,
  arrangementIndex: number,
  registeredViewIds: Set<string>,
  ctx: RefinementCtx,
  viewResolve?: ZodInfer<typeof ViewResolveSchema>,
): void => {
  const effectiveScaleResolve = { ...(viewResolve?.scale ?? {}), ...(arrangement.resolve?.scale ?? {}) };
  for (const role of arrangement.sharedRoles) {
    if (effectiveScaleResolve[role] === 'independent' && arrangement.resolve?.scale?.[role] !== 'independent') {
      ctx.addIssue({
        code: 'custom',
        path: ['arrangements', arrangementIndex, 'resolve', 'scale', role],
        message: `tracks arrangement "${arrangement.id}" cannot mark shared role "${role}" as independent in resolve.scale`,
      });
    }
  }

  const arrangementLocalViewIds = new Set<string>();
  arrangement.tracks.forEach((track, trackIndex) => {
    const trackView = resolveTrackViewId(arrangement, track);
    if (arrangementLocalViewIds.has(trackView)) return;
    arrangementLocalViewIds.add(trackView);

    if (registeredViewIds.has(trackView)) {
      ctx.addIssue({
        code: 'custom',
        path: ['arrangements', arrangementIndex, 'tracks', trackIndex, 'view'],
        message: `track view id "${trackView}" conflicts with another coordinate view id`,
      });
    }

    registeredViewIds.add(trackView);
  });
};
