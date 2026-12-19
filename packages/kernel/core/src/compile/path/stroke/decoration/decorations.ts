import { formatPropertyPath } from '@retikz/foundation';

import type { PaintResource, ScenePrimitive } from '../../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../../error';
import type { StrokePathResolution } from '../../../../resolve';
import { createPaintRegistry } from '../../../resource';
import type { PaintRegistry, RegisterPaint } from '../../../resource';
import { calculateBoundsOfPrimitives } from '../../../scene';
import type { StrokePositionModel } from '../geometry';
import { sampleStrokePosition } from '../geometry';
import type {
  CompiledStrokeAppearance,
  LoweredStrokePathGeometry,
  PreparedStrokeMarkLayout,
  PreparedStrokePathEmit,
  StrokePathCompileContext,
  StrokePathLayout,
} from '../types';
import { placeEndpointArrow } from './endpoint-contact';
import type { EndpointArrowSpecs } from './endpoint-contact';
import { emitMarkPrimitives, emitLocalMarkVisual, bindMarkVisual, placeMarkPrimitives, placeStrokeMark } from './marks';
import { calculateEndpointArrowContact, emitEndpointArrowMark } from './shrink';

/** 读取当前箭头声明对应的已解析尺寸与 provider */
const endpointResolutionOf = (resolution: StrokePathResolution, endpoint: 'start' | 'end') => {
  const arrow = resolution.canonicalPath.arrow?.[endpoint];
  if (arrow === undefined) return undefined;
  const binding = resolution.stroke.arrowMap.get(arrow);
  if (binding === undefined)
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `Missing arrow binding at ${formatPropertyPath(resolution.irPath)}.arrow.${endpoint}`,
    );
  return { arrow, binding };
};

/** 箭头的几何接触长度由 canon 计算，无需生成内容 */
export const calculateStrokeEndpointContact = (
  resolution: StrokePathResolution,
  endpointSource: LoweredStrokePathGeometry['endpointSource'],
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
export const layoutStrokeMarks = (
  resolution: StrokePathResolution,
  positions: StrokePositionModel | undefined,
  context: StrokePathCompileContext,
  prepared?: Array<PreparedStrokeMarkLayout>,
): StrokePathLayout['marks'] =>
  (resolution.canonicalPath.marks ?? []).map((mark, index) => {
    const cached = prepared?.[index]?.placement;
    if (cached !== undefined) return { placement: cached };
    const sample =
      positions === undefined
        ? undefined
        : sampleStrokePosition(positions, mark.position, mark.positionMode, mark.positionGeometry)?.visual;
    if (sample === undefined)
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Compile,
        `Cannot locate mark on a zero-length path at ${formatPropertyPath(resolution.irPath)}.marks[${index}]`,
      );
    const binding = resolution.stroke.markMap.get(mark);
    if (binding === undefined)
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Compile,
        `Missing mark binding at ${formatPropertyPath([...resolution.irPath, 'marks', index])}`,
      );
    return {
      placement: {
        point: sample.point,
        transforms: placeStrokeMark(binding, sample, {
          round: context.round,
          rotate: mark.rotate,
          strokeWidth: resolution.canonicalPath.strokeWidth,
        }),
      },
    };
  });

/** 复用局部箭头内容，将当前端点接触补偿应用于独立输出 */
export const emitStrokeArrows = (
  resolution: StrokePathResolution,
  layout: StrokePathLayout,
  context: StrokePathCompileContext,
  registerPaint: RegisterPaint,
  prepared?: PreparedStrokePathEmit['arrows'],
) => {
  const slots: NonNullable<PreparedStrokePathEmit['arrows']> = {};
  const specs: EndpointArrowSpecs = {};
  for (const endpoint of ['start', 'end'] as const) {
    const bound = endpointResolutionOf(resolution, endpoint);
    if (bound === undefined) continue;
    const content =
      prepared?.[endpoint]?.content ??
      emitMarkPrimitives(bound.binding, context.round, registerPaint, {
        label: `Arrow '${bound.binding.mark.shape}'`,
        providerKey: `arrow:${bound.binding.mark.shape}`,
      });
    slots[endpoint] = { content };
    const spec = placeEndpointArrow(
      emitEndpointArrowMark(bound.binding, bound.arrow.endpointOverlap ?? 0, content),
      layout.body.contacts[endpoint],
    );
    if (spec !== undefined) {
      if (endpoint === 'start') specs.arrowStart = spec;
      else specs.arrowEnd = spec;
    }
  }
  return { slots, specs };
};

/** 复用标记内容或整体输出，补齐宿主外观与放置 */
export const emitStrokeMarks = (
  resolution: StrokePathResolution,
  layout: StrokePathLayout,
  context: StrokePathCompileContext,
  options: {
    appearanceOf: () => CompiledStrokeAppearance;
    registerPaint: RegisterPaint;
    prepared?: PreparedStrokePathEmit['marks'];
  },
) => {
  const { appearanceOf, registerPaint, prepared } = options;
  const slots: NonNullable<PreparedStrokePathEmit['marks']> = [];
  const primitives: Array<ScenePrimitive> = [];
  for (const [index, mark] of (resolution.canonicalPath.marks ?? []).entries()) {
    const cached = prepared?.[index];
    if (cached?.overall !== undefined) {
      slots.push(cached);
      primitives.push(cached.overall);
      continue;
    }
    const binding = resolution.stroke.markMap.get(mark);
    const location = formatPropertyPath([...resolution.irPath, 'marks', index]);
    if (binding === undefined)
      throw new RetikzCoreError(RetikzCoreErrorCode.Compile, `Missing mark binding at ${location}`);
    const content =
      cached?.content ??
      bindMarkVisual(layout.marks[index].visual!, binding, context.round, registerPaint, {
        label: `Mark '${binding.definition.name}' at ${location}`,
      });
    const appearance = appearanceOf();
    const overall = placeMarkPrimitives(content, binding, layout.marks[index].placement.transforms, {
      contextStroke: appearance.stroke ?? 'currentColor',
      hostOpacity: appearance.opacity,
    });
    slots.push({ content, overall });
    primitives.push(overall);
  }
  return { slots, primitives };
};

/** 唯一依赖图元包络的部分：沿线标记，箭头、主体及标签不在这里绘制 */
export const measureStrokeMarkBounds = (
  resolution: StrokePathResolution,
  marks: StrokePathLayout['marks'],
  context: StrokePathCompileContext,
  prepared?: Array<PreparedStrokeMarkLayout>,
) => {
  let local: PaintRegistry | undefined;
  const paints = new Map<string, PaintResource>();
  const groups = marks.map((slot, index) => {
    const mark = resolution.canonicalPath.marks![index];
    const binding = resolution.stroke.markMap.get(mark)!;
    const cached = prepared?.[index]?.visual;
    if (!cached && (typeof binding.mark.stroke === 'object' || typeof binding.mark.fill === 'object'))
      local ??= createPaintRegistry(context.round);
    const location = formatPropertyPath([...resolution.irPath, 'marks', index]);
    slot.visual =
      cached ??
      emitLocalMarkVisual(binding, context.round, local, {
        label: "Mark '" + binding.definition.name + "' at " + location,
        providerKey: 'mark:' + binding.definition.name,
      });
    // 各标记只保留自身的传递资源，包络计算也必须含复用项
    for (const resource of slot.visual.resources) paints.set(resource.id, resource);
    return placeMarkPrimitives(slot.visual.content, binding, slot.placement.transforms, {
      contextStroke:
        typeof resolution.canonicalPath.stroke === 'string' ? resolution.canonicalPath.stroke : 'currentColor',
      hostOpacity: resolution.canonicalPath.opacity,
    });
  });
  return calculateBoundsOfPrimitives(groups, { paints: [...paints.values()], clips: [] });
};
