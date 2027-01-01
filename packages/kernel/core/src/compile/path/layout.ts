import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import type { Transform } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { PathResolution } from '../../resolve';
import { createContractViolationError } from '../../resolve';
import type { IRPosition } from '../../schemas';
import { hasPreparedOverall } from '../_shared';
import {
  buildPathInterruptionIntervals,
  calculatePathEndpointContact,
  layoutPathMarks,
  lowerPathBody,
  measurePathMarkBounds,
} from './decoration';
import type { LoweredPathBody, PathInterruptionProtectedRange } from './decoration';
import { buildPathMetrics, buildPathPositionModel, lowerPathGeometry } from './geometry';
import type { PathInterruptionLabel } from './geometry';
import { layoutPathLabels, visitPathLabels } from './label';
import { projectPathTransforms } from './output';
import { bindPathTargets, createPathTargetView } from './target';
import type { CompiledPathLayout, PathLayoutContext, PathLayoutResult, PreparedPathCompilation } from './types';

type PathLayoutData = Readonly<{
  labels: ReturnType<typeof layoutPathLabels>;
  marks: ReturnType<typeof layoutPathMarks>;
  body: LoweredPathBody;
  transforms: ReadonlyArray<Readonly<Transform>>;
}>;

const pathLayoutData = new WeakMap<CompiledPathLayout, PathLayoutData>();

/** 仅允许绘制阶段读取由本模块登记的局部布局与宿主变换 */
export const readPathLayoutData = (layout: CompiledPathLayout): PathLayoutData => {
  const data = pathLayoutData.get(layout);
  if (data === undefined) throw createContractViolationError('Prepared Path layout is not authentic.');
  return data;
};

const assertFiniteBoundsPoints = (
  points: ReadonlyArray<IRPosition>,
  irPath: PropertyPath,
  stage?: 'rotate / scale',
): void => {
  for (let index = 0; index < points.length; index++) {
    const [x, y] = points[index];
    if (Number.isFinite(x) && Number.isFinite(y)) continue;
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      stage === undefined
        ? `Path at ${formatPropertyPath(irPath)} produced a non-finite bounds point at index ${index}.`
        : `Path at ${formatPropertyPath(irPath)} ${stage} produced a non-finite bounds point at index ${index}.`,
    );
  }
};

/** 绑定目标并求路径与装饰的布局，保留绘制阶段所需的局部几何和变换 */
export const layoutPath = (
  resolution: PathResolution,
  context: PathLayoutContext,
  prepared?: PreparedPathCompilation,
): PathLayoutResult => {
  const layout = prepared?.layout;
  if (
    hasPreparedOverall(prepared?.emit) &&
    (!hasPreparedOverall(layout) || (prepared.emit.overall === null) !== (layout.overall === null))
  )
    throw createContractViolationError('Prepared Path emit requires a matching layout.');
  if (hasPreparedOverall(layout)) {
    const targetMap = prepared?.targetMap;
    if (targetMap === undefined) throw createContractViolationError('Prepared Path layout requires a targetMap.');
    if (layout.overall !== null && !pathLayoutData.has(layout.overall))
      throw createContractViolationError('Prepared Path layout is not authentic.');
    return { targetMap, layout };
  }
  const bound = bindPathTargets(resolution, context, prepared?.targetMap);
  const { targetMap, canonicalPath: path } = bound;
  const { round, onWarn, boundaryStore, resolveTransform } = context;
  const geometry =
    layout?.geometry !== undefined
      ? layout.geometry
      : lowerPathGeometry(
          bound,
          createPathTargetView(
            targetMap,
            (code, message, reference) => onWarn({ code, message, path: reference?.irPath ?? resolution.irPath }),
            boundaryStore,
            resolveTransform,
          ),
          context,
        );
  if (geometry === null) return { targetMap, layout: { ...layout, geometry, overall: null } };
  const needsMetrics =
    path.label?.some((_, index) => layout?.labels?.host?.[index]?.placement === undefined) ||
    path.marks?.some((_, index) => layout?.marks?.[index]?.placement === undefined) ||
    path.children.some(
      (step, index) =>
        'label' in step && step.label !== undefined && layout?.labels?.steps?.[index]?.placement === undefined,
    ) ||
    (layout?.body === undefined &&
      (path.label?.some(label => label.interrupt) ||
        path.children.some(step => 'label' in step && step.label?.interrupt)));
  const metrics =
    layout?.metrics ?? (needsMetrics ? buildPathMetrics(geometry.commands, geometry.stepIndexes) : undefined);
  const positions =
    layout?.positions ??
    (metrics === undefined ? undefined : buildPathPositionModel(geometry, metrics, layout?.originalMetrics));
  const interruptions: Array<PathInterruptionLabel> = [];
  const labels = layoutPathLabels(
    bound,
    positions,
    context,
    layout?.body === undefined ? interruptions : undefined,
    layout?.labels,
  );
  const marks = layoutPathMarks(bound, positions, round, layout?.marks);
  let body = layout?.body;
  if (body === undefined) {
    const contact = calculatePathEndpointContact(bound, geometry.endpointSource);
    const protectedRanges: Array<PathInterruptionProtectedRange> = [];
    const first = metrics?.occurrences.find(occurrence => occurrence.command.kind !== 'close');
    const last = metrics?.occurrences.findLast(occurrence => occurrence.command.kind !== 'close');
    const strokeWidth = path.strokeWidth;
    if (path.arrow?.start !== undefined && first !== undefined)
      protectedRanges.push({
        subPathIndex: first.subPathIndex,
        start: first.logicalStart,
        end: Math.min(first.logicalEnd, first.logicalStart + contact.shrinkStart * strokeWidth + strokeWidth / 2),
      });
    if (path.arrow?.end !== undefined && last !== undefined)
      protectedRanges.push({
        subPathIndex: last.subPathIndex,
        start: Math.max(last.logicalStart, last.logicalEnd - contact.shrinkEnd * strokeWidth - strokeWidth / 2),
        end: last.logicalEnd,
      });
    body = lowerPathBody({
      commands: geometry.commands,
      metrics,
      intervals: buildPathInterruptionIntervals(interruptions, strokeWidth, protectedRanges),
      contact,
      strokeWidth,
      round,
    });
  }
  const localBoundsPoints = [...geometry.boundsPoints];
  visitPathLabels(bound, labels, (_, slot) => {
    if (slot?.placement) {
      for (const point of slot.placement.boundsPoints) localBoundsPoints.push(point);
    }
  });
  if (marks.length) {
    const bounds = measurePathMarkBounds(bound, marks, round, layout?.marks);
    for (const mark of marks) localBoundsPoints.push(mark.placement.point);
    if (bounds) localBoundsPoints.push([bounds.x, bounds.y], [bounds.x + bounds.width, bounds.y + bounds.height]);
  }
  assertFiniteBoundsPoints(localBoundsPoints, resolution.irPath);
  const { boundsPoints, transforms } = projectPathTransforms(path, localBoundsPoints, round);
  if (transforms.length > 0) assertFiniteBoundsPoints(boundsPoints, resolution.irPath, 'rotate / scale');

  const overall: CompiledPathLayout = Object.freeze({
    boundsPoints: Object.freeze(boundsPoints.map(([x, y]) => Object.freeze([x, y]) as IRPosition)),
  });
  pathLayoutData.set(overall, {
    labels,
    marks,
    body,
    transforms: Object.freeze(transforms.map(transform => Object.freeze({ ...transform }))),
  });
  return { targetMap, layout: { geometry, metrics, positions, labels, marks, body, overall } };
};
