import { formatPropertyPath } from '@retikz/foundation';

import type { PaintResource, ScenePrimitive } from '../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../error';
import type { PathResolution } from '../../../resolve';
import { createPaintRegistry } from '../../resource';
import type { PaintRegistry, RegisterPaint } from '../../resource';
import { calculateBoundsOfPrimitives } from '../../scene';
import type { LoweredPathGeometry, PathPositionModel } from '../geometry';
import { samplePathPosition } from '../geometry';
import { placeEndpointArrow } from './endpoint-contact';
import type { CompiledEndpointArrows, PathEndpointPlacements } from './endpoint-contact';
import { emitMarkPrimitives, emitLocalMarkVisual, bindMarkVisual, placeMarkPrimitives, placePathMark } from './marks';
import { calculateEndpointArrowContact, emitEndpointArrowMark } from './shrink';
import type {
  CompiledPathAppearance,
  MeasuredPathMark,
  PathArrowSlots,
  PathMarkPlacement,
  PreparedPathArrowEmit,
  PreparedPathMarkEmit,
  PreparedPathMarkLayout,
} from './types';

/** 已完成放置的标记，局部视觉由边界测量补齐 */
type PlacedPathMark = Readonly<{ placement: PathMarkPlacement }>;

/** 读取当前箭头声明对应的已解析尺寸与 provider */
const endpointResolutionOf = (resolution: PathResolution, endpoint: 'start' | 'end') => {
  const arrow = resolution.canonicalPath.arrow?.[endpoint];
  if (arrow === undefined) return undefined;
  const binding = resolution.arrowMap.get(arrow);
  if (binding === undefined)
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `Missing arrow binding at ${formatPropertyPath(resolution.irPath)}.arrow.${endpoint}`,
    );
  return { arrow, binding };
};

/** 箭头的几何接触长度由 canon 计算，无需生成内容 */
export const calculatePathEndpointContact = (
  resolution: PathResolution,
  endpointSource: LoweredPathGeometry['endpointSource'],
) => {
  const shrinkOf = (endpoint: 'start' | 'end', autoBoundary: boolean) => {
    const bound = endpointResolutionOf(resolution, endpoint);
    if (bound === undefined) return 0;
    const contact = calculateEndpointArrowContact(bound.binding, bound.arrow.endpointOverlap ?? 0);
    return contact.shrink + (autoBoundary ? contact.boundaryOuterInset : 0);
  };
  return {
    shrinkStart: shrinkOf('start', endpointSource.firstAutoBoundary),
    shrinkEnd: shrinkOf('end', endpointSource.lastAutoBoundary),
  };
};

/** 沿截断前路径计算逐标记的放置，可独立复用 */
export const layoutPathMarks = (
  resolution: PathResolution,
  positions: PathPositionModel | undefined,
  options: Readonly<{
    round: (value: number) => number;
    prepared?: ReadonlyArray<PreparedPathMarkLayout>;
  }>,
): Array<PlacedPathMark> => {
  const { round, prepared } = options;
  return (resolution.canonicalPath.marks ?? []).map((mark, index) => {
    const cached = prepared?.[index]?.placement;
    if (cached !== undefined) return { placement: cached };
    const sample =
      positions === undefined
        ? undefined
        : samplePathPosition(positions, {
            position: mark.position,
            mode: mark.positionMode,
            geometry: mark.positionGeometry,
          })?.visual;
    if (sample === undefined)
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Compile,
        `Cannot locate mark on a zero-length path at ${formatPropertyPath(resolution.irPath)}.marks[${index}]`,
      );
    const binding = resolution.markMap.get(mark);
    if (binding === undefined)
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Compile,
        `Missing mark binding at ${formatPropertyPath([...resolution.irPath, 'marks', index])}`,
      );
    return {
      placement: {
        point: sample.point,
        transforms: placePathMark(binding, sample, {
          round,
          rotate: mark.rotate,
          strokeWidth: resolution.canonicalPath.strokeWidth,
        }),
      },
    };
  });
};

/** 复用局部箭头内容，将当前端点接触补偿应用于独立输出 */
export const emitPathArrows = (
  resolution: PathResolution,
  contacts: PathEndpointPlacements,
  context: Readonly<{
    round: (value: number) => number;
    registerPaint: RegisterPaint;
    prepared?: PathArrowSlots<PreparedPathArrowEmit>;
  }>,
) => {
  const { round, registerPaint, prepared } = context;
  const slots: PathArrowSlots<PreparedPathArrowEmit> = {};
  const arrows: CompiledEndpointArrows = {};
  for (const endpoint of ['start', 'end'] as const) {
    const bound = endpointResolutionOf(resolution, endpoint);
    if (bound === undefined) continue;
    const content =
      prepared?.[endpoint]?.content ??
      emitMarkPrimitives(bound.binding, round, registerPaint, {
        label: `Arrow '${bound.binding.mark.shape}'`,
        providerKey: `arrow:${bound.binding.mark.shape}`,
      });
    slots[endpoint] = { content };
    const arrow = placeEndpointArrow(
      emitEndpointArrowMark(bound.binding, bound.arrow.endpointOverlap ?? 0, content),
      contacts[endpoint],
    );
    if (arrow !== undefined) {
      if (endpoint === 'start') arrows.arrowStart = arrow;
      else arrows.arrowEnd = arrow;
    }
  }
  return { slots, arrows };
};

/** 复用标记内容或整体输出，补齐宿主外观与放置 */
export const emitPathMarks = (
  resolution: PathResolution,
  marks: ReadonlyArray<MeasuredPathMark>,
  context: Readonly<{
    round: (value: number) => number;
    getOrCreateAppearance: () => CompiledPathAppearance;
    registerPaint: RegisterPaint;
    prepared?: ReadonlyArray<PreparedPathMarkEmit>;
  }>,
) => {
  const { round, getOrCreateAppearance, registerPaint, prepared } = context;
  const slots: Array<PreparedPathMarkEmit> = [];
  const primitives: Array<ScenePrimitive> = [];
  for (const [index, mark] of (resolution.canonicalPath.marks ?? []).entries()) {
    const cached = prepared?.[index];
    if (cached?.overall !== undefined) {
      slots.push(cached);
      primitives.push(cached.overall);
      continue;
    }
    const binding = resolution.markMap.get(mark);
    const location = formatPropertyPath([...resolution.irPath, 'marks', index]);
    if (binding === undefined)
      throw new RetikzCoreError(RetikzCoreErrorCode.Compile, `Missing mark binding at ${location}`);
    const content =
      cached?.content ??
      bindMarkVisual(marks[index].visual, binding, {
        round,
        registerPaint,
        label: `Mark '${binding.definition.name}' at ${location}`,
      });
    const appearance = getOrCreateAppearance();
    const overall = placeMarkPrimitives(content, binding, marks[index].placement.transforms, {
      contextStroke: appearance.stroke ?? 'currentColor',
      hostOpacity: appearance.opacity,
    });
    slots.push({ content, overall });
    primitives.push(overall);
  }
  return { slots, primitives };
};

/** 唯一依赖图元包络的部分：沿线标记，箭头、主体及标签不在这里绘制；返回不可变测量标记与联合包围盒 */
export const measurePathMarkBounds = (
  resolution: PathResolution,
  marks: ReadonlyArray<PlacedPathMark>,
  options: Readonly<{
    round: (value: number) => number;
    prepared?: ReadonlyArray<PreparedPathMarkLayout>;
  }>,
): { marks: Array<MeasuredPathMark>; bounds: ReturnType<typeof calculateBoundsOfPrimitives> } => {
  const { round, prepared } = options;
  const declaredMarks = resolution.canonicalPath.marks ?? [];
  let local: PaintRegistry | undefined;
  const paints = new Map<string, PaintResource>();
  const measured: Array<MeasuredPathMark> = [];
  const groups = marks.map((slot, index) => {
    const mark = declaredMarks[index];
    const binding = resolution.markMap.get(mark);
    const location = formatPropertyPath([...resolution.irPath, 'marks', index]);
    if (binding === undefined)
      throw new RetikzCoreError(RetikzCoreErrorCode.Compile, `Missing mark binding at ${location}`);
    const cached = prepared?.[index]?.visual;
    if (!cached && (typeof binding.mark.stroke === 'object' || typeof binding.mark.fill === 'object'))
      local ??= createPaintRegistry(round);
    const visual =
      cached ??
      emitLocalMarkVisual(binding, round, local, {
        label: `Mark '${binding.definition.name}' at ${location}`,
        providerKey: `mark:${binding.definition.name}`,
      });
    measured.push({ placement: slot.placement, visual });
    // 各标记只保留自身的传递资源，包络计算也必须含复用项
    for (const resource of visual.resources) paints.set(resource.id, resource);
    return placeMarkPrimitives(visual.content, binding, slot.placement.transforms, {
      contextStroke:
        typeof resolution.canonicalPath.stroke === 'string' ? resolution.canonicalPath.stroke : 'currentColor',
      hostOpacity: resolution.canonicalPath.opacity,
    });
  });
  return {
    marks: measured,
    bounds: calculateBoundsOfPrimitives(groups, { paints: [...paints.values()], clips: [] }),
  };
};
