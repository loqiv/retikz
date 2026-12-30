import type { WithRequiredProperties } from '@retikz/foundation';
import { RAD_TO_DEG } from '@retikz/math';

import type { ScenePrimitive } from '../../contract';
import type { CanonicalNode } from '../../resolve';
import { hasPreparedOverall, partitionGroupElementAnimations } from '../_shared';
import { emitCompiledNodeText } from './content';
import { emitNodeLabelPrimitives, calculateNodeLabelExtentPoints } from './label';
import { emitNodeShapePrimitives } from './shape';
import type { CompiledNode, NodeCompileContext, NodeEmitOutput, PreparedNodeEmit } from './types';

/** 组装局部绘制产物、节点元数据和边界 */
const emitNodeOutput = (
  canon: CanonicalNode,
  layout: CompiledNode['layout'],
  drawing: Required<Pick<PreparedNodeEmit, 'content' | 'frame'>> & { labels: Array<Array<ScenePrimitive>> },
  round: (value: number) => number,
): NodeEmitOutput => {
  const { overall, allocationPoints } = layout;
  const { geometry, text } = overall;
  const { style, animations } = canon;
  const metadata = {
    ...(canon.classes === undefined ? {} : { classes: canon.classes }),
    ...(canon.id === undefined ? {} : { id: canon.id }),
    ...(canon.meta === undefined ? {} : { meta: canon.meta }),
  };
  const { rect: visualRect } = geometry;
  const rotated = (visualRect.rotate ?? 0) !== 0;
  const primitiveMetadata = { ...metadata, ...(animations.length === 0 ? {} : { animations }) };
  const needsClassHostGroup = canon.classes !== undefined && drawing.frame.length !== 1;
  let primitives: Array<ScenePrimitive>;
  if (rotated || text !== undefined || needsClassHostGroup) {
    const { group: groupAnimations, primitive: frameAnimations } = partitionGroupElementAnimations(animations);
    const hasFrame = drawing.frame.length > 0;
    const ownerAnimations = hasFrame ? groupAnimations : animations;
    const frame =
      !hasFrame || frameAnimations.length === 0
        ? drawing.frame
        : drawing.frame.map(primitive => ({
            ...primitive,
            animations:
              primitive.animations === undefined ? frameAnimations : [...primitive.animations, ...frameAnimations],
          }));
    primitives = [
      {
        type: 'group',
        ...metadata,
        ...(ownerAnimations.length === 0 ? {} : { animations: ownerAnimations }),
        children: [...frame, ...drawing.content, ...drawing.labels.flat()],
        ...(rotated
          ? {
              transforms: [
                {
                  kind: 'rotate',
                  degrees: round((visualRect.rotate ?? 0) * RAD_TO_DEG),
                  cx: round(visualRect.x),
                  cy: round(visualRect.y),
                },
              ],
            }
          : {}),
      },
    ];
  } else {
    primitives = [
      ...drawing.frame.map(primitive => ({ ...primitive, ...primitiveMetadata })),
      ...drawing.content,
      ...drawing.labels.flat(),
    ];
  }
  return {
    primitives,
    bounds: [
      {
        boundsPoints: allocationPoints,
        shadow: style.shadow,
      },
      { boundsPoints: calculateNodeLabelExtentPoints(overall) },
    ],
  };
};

/** 复用已准备的节点绘制产物并计算缺失部分，不判断跨次复用条件 */
export const emitNode = (
  canon: CanonicalNode,
  layout: CompiledNode['layout'],
  context: Pick<NodeCompileContext, 'round' | 'registerPaint' | 'registerClipPath' | 'boundaryState'>,
  prepared?: PreparedNodeEmit,
): WithRequiredProperties<PreparedNodeEmit, 'overall'> => {
  if (hasPreparedOverall(prepared)) return prepared;

  const { overall } = layout;
  const { round, registerPaint } = context;
  const drawing = {
    frame:
      prepared?.frame ?? emitNodeShapePrimitives(overall.geometry.rect, canon.style, canon.shape, round, registerPaint),
    content: prepared?.content ?? emitCompiledNodeText(overall, canon, context),
    labels: (overall.labels ?? []).map(
      (_, index) => prepared?.labels?.[index]?.overall ?? emitNodeLabelPrimitives(overall, canon, index, context),
    ),
  };
  return {
    ...drawing,
    labels: drawing.labels.map(label => ({ overall: label })),
    overall: emitNodeOutput(canon, layout, drawing, round),
  };
};
