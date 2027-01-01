import type { WithRequiredProperties } from '@retikz/foundation';

import type { PathResolution } from '../../resolve';
import { createContractViolationError } from '../../resolve';
import { hasPreparedOverall } from '../_shared';
import type { CompiledPathAppearance } from './decoration';
import {
  emitPathArrows,
  emitPathMarks,
  emitInterruptedPathFragments,
  splitSubPathsForEndpointArrows,
} from './decoration';
import { emitPathLabels } from './label';
import { wrapPathPrimitiveOutput } from './output';
import type { CompiledPath, PreparedPathEmit, PathEmitContext } from './types';

/** 复用局部绘制产物，为当前输出绑定宿主身份和独立的变换副本 */
export const emitPath = (
  resolution: PathResolution,
  layout: CompiledPath['layout'],
  context: PathEmitContext,
  prepared?: PreparedPathEmit,
): WithRequiredProperties<PreparedPathEmit, 'overall'> => {
  if (hasPreparedOverall(prepared)) {
    if ((prepared.overall === null) !== (layout.overall === null))
      throw createContractViolationError('Prepared Path emit requires a matching layout.');
    return prepared;
  }
  if (layout.overall === null) return { ...prepared, overall: null };
  const layoutData = layout.overall;
  const { registerPaint } = context;
  const { canonicalPath: canon } = resolution;
  // 将已解析路径样式转换为 Scene 路径外观，并注册绘制资源
  let appearance: CompiledPathAppearance | undefined;
  const getOrCreateAppearance = (): CompiledPathAppearance =>
    (appearance ??= {
      stroke: registerPaint(canon.stroke) ?? 'currentColor',
      strokeWidth: canon.strokeWidth,
      fill: registerPaint(canon.fill) ?? 'none',
      ...(canon.fillRule === 'nonzero' ? {} : { fillRule: canon.fillRule }),
      ...(canon.dashPattern.length === 0 ? {} : { dashPattern: canon.dashPattern }),
      ...(canon.dashOffset === 0 ? {} : { dashOffset: canon.dashOffset }),
      ...(canon.lineCap === 'butt' ? {} : { lineCap: canon.lineCap }),
      ...(canon.lineJoin === 'miter' ? {} : { lineJoin: canon.lineJoin }),
      ...(canon.opacity === 1 ? {} : { opacity: canon.opacity }),
      ...(canon.fillOpacity === 1 ? {} : { fillOpacity: canon.fillOpacity }),
      ...(canon.strokeOpacity === 1 ? {} : { strokeOpacity: canon.strokeOpacity }),
      ...(canon.shadow === undefined ? {} : { shadow: canon.shadow }),
      ...(canon.blendMode === 'normal' ? {} : { blendMode: canon.blendMode }),
    });

  const labels = emitPathLabels(resolution, layoutData.labels, {
    round: context.round,
    registerClipPath: context.registerClipPath,
    prepared: prepared?.labels,
  });
  const marks = emitPathMarks(resolution, layoutData.marks, {
    round: context.round,
    getOrCreateAppearance,
    registerPaint,
    prepared: prepared?.marks,
  });

  let body = prepared?.body;
  let arrowSlots: PreparedPathEmit['arrows'];
  if (body === undefined) {
    const arrowOutput = emitPathArrows(resolution, layoutData.body.contacts, {
      round: context.round,
      registerPaint,
      prepared: prepared?.arrows,
    });
    arrowSlots = arrowOutput.slots;
    body =
      layoutData.body.kind === 'continuous'
        ? splitSubPathsForEndpointArrows(layoutData.body.commands, getOrCreateAppearance(), arrowOutput.arrows)
        : emitInterruptedPathFragments(layoutData.body.fragments, getOrCreateAppearance(), arrowOutput.arrows);
  }

  const primitives = wrapPathPrimitiveOutput({
    path: canon,
    bodyPrimitives: [body, ...marks.primitives, ...labels.primitives],
    transforms: layoutData.transforms.length === 0 ? [] : layoutData.transforms.map(transform => ({ ...transform })),
  });
  return {
    ...prepared,
    body,
    labels: labels.slots,
    marks: marks.slots,
    ...(arrowSlots === undefined ? {} : { arrows: arrowSlots }),
    overall: { primitives, boundsPoints: [...layoutData.boundsPoints] },
  };
};
