import type { StrokePathResolution } from '../../../resolve';
import { hasPreparedOverall } from '../../_shared';
import type { RegisterPaint } from '../../resource';
import {
  emitStrokeArrows,
  emitStrokeLabels,
  emitStrokeMarks,
  emitInterruptedPathFragments,
  splitSubPathsForEndpointArrows,
} from './decoration';
import type {
  CompiledStrokeAppearance,
  CompiledStrokePath,
  PreparedStrokePathEmit,
  StrokePathCompileContext,
  StrokePathLayout,
} from './types';

/** 复用图元原子产物，应用当前宿主包装并返回已知绘制阶段 */
export const emitStrokePath = (
  resolution: StrokePathResolution,
  layout: StrokePathLayout | null,
  context: StrokePathCompileContext,
  prepared?: PreparedStrokePathEmit,
): CompiledStrokePath['emit'] => {
  if (hasPreparedOverall(prepared)) return prepared;
  if (layout === null) return { ...prepared, overall: null };
  const registerPaint: RegisterPaint =
    context.options?.registerPaint ?? (paint => (typeof paint === 'string' || paint === undefined ? paint : undefined));
  const { canonicalPath: canon } = resolution;
  // 将已解析路径样式转换为 Scene 路径外观，并注册绘制资源
  let appearance: CompiledStrokeAppearance | undefined;
  const getOrCreateAppearance = (): CompiledStrokeAppearance =>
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

  const labels = emitStrokeLabels(resolution, layout.labels, context, prepared?.labels);
  const marks = emitStrokeMarks(resolution, layout.marks, context.round, {
    appearanceOf: getOrCreateAppearance,
    registerPaint,
    prepared: prepared?.marks,
  });
  const arrows =
    prepared?.body === undefined
      ? emitStrokeArrows(resolution, layout.body.contacts, context.round, registerPaint, prepared?.arrows)
      : undefined;
  const body =
    prepared?.body ??
    (layout.body.kind === 'continuous'
      ? splitSubPathsForEndpointArrows(layout.body.commands, getOrCreateAppearance(), arrows!.specs)
      : emitInterruptedPathFragments(layout.body.fragments, getOrCreateAppearance(), arrows!.specs));
  const overall = { primitives: [body, ...marks.primitives, ...labels.primitives], boundsPoints: layout.boundsPoints };
  return {
    ...prepared,
    body,
    labels: labels.slots,
    marks: marks.slots,
    ...(arrows === undefined ? {} : { arrows: arrows.slots }),
    overall,
  };
};
