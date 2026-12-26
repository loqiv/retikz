import { BendOutAngleSchema, BendInAngleSchema, BendLoosenessSchema, SmoothTensionSchema } from '@retikz/core';

import type {
  CanonicalFlowLayoutOptions,
  CanonicalFlowPlacement,
  FlowLayoutDefinition,
  FlowLayoutRouting,
} from '../../contract';
import type { IRFlowLayout, IRFlowLayoutIntent, IRFlowRouting } from '../../schemas';

const DEFAULT_SMOOTH_TENSION = SmoothTensionSchema.parse(undefined);
const DEFAULT_BEND_OUT_ANGLE = BendOutAngleSchema.parse(undefined);
const DEFAULT_BEND_IN_ANGLE = BendInAngleSchema.parse(undefined);
const DEFAULT_BEND_LOOSENESS = BendLoosenessSchema.parse(undefined);

/** 解析固定排列容器的完整有效配置（间距优先级：容器显式 `gap` > 作用域 `nodeGap` > 布局定义物理轴默认间距） */
export const resolveFlowPlacement = (
  source: IRFlowLayout,
  layout: IRFlowLayoutIntent,
  definition: FlowLayoutDefinition,
): CanonicalFlowPlacement =>
  source.kind === 'linear'
    ? {
        kind: source.kind,
        direction: source.direction,
        gap:
          source.gap ??
          layout.nodeGap ??
          (source.direction === 'left' || source.direction === 'right'
            ? definition.defaults.placementGap.horizontal
            : definition.defaults.placementGap.vertical),
        align: source.align ?? 'center',
        ...(source.excludeFromBounds === undefined ? {} : { excludeFromBounds: source.excludeFromBounds }),
      }
    : {
        kind: source.kind,
        gap: {
          row:
            (typeof source.gap === 'number' ? source.gap : source.gap?.row) ??
            layout.nodeGap ??
            definition.defaults.placementGap.vertical,
          column:
            (typeof source.gap === 'number' ? source.gap : source.gap?.column) ??
            layout.nodeGap ??
            definition.defaults.placementGap.horizontal,
        },
        reserveLabelSpace: source.reserveLabelSpace ?? true,
        placements: source.placements,
        ...(source.excludeFromBounds === undefined ? {} : { excludeFromBounds: source.excludeFromBounds }),
      };

const resolveFlowLayoutRouting = (
  definition: FlowLayoutDefinition,
  intent: IRFlowRouting | undefined,
  inheritedRouting: FlowLayoutRouting | undefined,
): FlowLayoutRouting => {
  const routing = intent ?? inheritedRouting ?? definition.defaults.routing;
  if (routing.kind === 'smooth') return { ...routing, tension: routing.tension ?? DEFAULT_SMOOTH_TENSION };
  if (routing.kind === 'curve' || routing.kind === 'cubic') return routing;
  if (routing.kind === 'straight') return { kind: routing.kind };
  if (routing.kind === 'bend') {
    const authored = intent?.kind === 'bend' ? intent : undefined;
    const ancestor = inheritedRouting?.kind === 'bend' ? inheritedRouting : undefined;
    const authoredOutAngle = authored !== undefined && 'outAngle' in authored ? authored.outAngle : undefined;
    const authoredInAngle = authored !== undefined && 'inAngle' in authored ? authored.inAngle : undefined;
    const authoredLooseness = authored !== undefined && 'looseness' in authored ? authored.looseness : undefined;
    const authoredBendDirection =
      authored !== undefined && 'bendDirection' in authored ? authored.bendDirection : undefined;
    const authoredBendAngle = authored !== undefined && 'bendAngle' in authored ? authored.bendAngle : undefined;
    const localTangents = authoredOutAngle !== undefined || authoredInAngle !== undefined;
    const localSymmetric = !localTangents && (authoredBendDirection !== undefined || authoredBendAngle !== undefined);
    const inheritedTangents = ancestor !== undefined && 'outAngle' in ancestor ? ancestor : undefined;
    if (localTangents || (!localSymmetric && inheritedTangents !== undefined)) {
      return {
        kind: 'bend',
        outAngle: authoredOutAngle ?? inheritedTangents?.outAngle ?? DEFAULT_BEND_OUT_ANGLE,
        inAngle: authoredInAngle ?? inheritedTangents?.inAngle ?? DEFAULT_BEND_IN_ANGLE,
        looseness: authoredLooseness ?? inheritedTangents?.looseness ?? DEFAULT_BEND_LOOSENESS,
      };
    }

    const inheritedSymmetric = ancestor !== undefined && !('outAngle' in ancestor) ? ancestor : undefined;
    const bendDirection = authoredBendDirection ?? inheritedSymmetric?.bendDirection;
    const bendAngle = authoredBendAngle ?? inheritedSymmetric?.bendAngle;

    return {
      kind: 'bend',
      ...(bendAngle === undefined ? {} : { bendAngle }),
      ...(bendDirection === undefined ? {} : { bendDirection }),
    };
  }

  const turnPosition =
    routing.kind === 'orthogonal'
      ? (('turnPosition' in routing ? routing.turnPosition : undefined) ??
        (inheritedRouting?.kind === 'orthogonal' ? inheritedRouting.turnPosition : undefined))
      : undefined;

  return {
    kind: routing.kind,
    ...(turnPosition === undefined ? {} : { turnPosition }),
    cornerRadius:
      ('cornerRadius' in routing ? routing.cornerRadius : undefined) ??
      (inheritedRouting !== undefined && 'cornerRadius' in inheritedRouting
        ? inheritedRouting.cornerRadius
        : undefined) ??
      definition.defaults.routing.orthogonalCornerRadius ??
      0,
  };
};

/** 按当前作用域显式意图、祖先作用域继承值与布局定义默认值的优先级，解析单个作用域的完整布局配置 */
export const resolveFlowLayout = (
  definition: FlowLayoutDefinition,
  intent: IRFlowLayoutIntent,
  inheritedLayout?: CanonicalFlowLayoutOptions,
  routing?: IRFlowRouting,
): CanonicalFlowLayoutOptions => ({
  direction: intent.direction ?? inheritedLayout?.direction ?? definition.defaults.direction,
  nodeGap: intent.nodeGap ?? inheritedLayout?.nodeGap ?? definition.defaults.nodeGap,
  rankGap: intent.rankGap ?? inheritedLayout?.rankGap ?? definition.defaults.rankGap,
  routing: resolveFlowLayoutRouting(definition, routing, inheritedLayout?.routing),
});
