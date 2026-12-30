import type { PathDefinitionLayoutContext, PathDefinitionLayout } from '../../contract';
import type { PathResolution } from '../../resolve';
import { createContractViolationError, guardProviderOutput } from '../../resolve';
import { snapshotProviderPosition } from '../_shared';
import { emitDefinedPath, createPathLayoutContext } from './host';
import type { PathSelection } from './host';
import { projectPathHostTransforms } from './stroke';
import { bindPathTargets } from './target';
import type {
  CompiledPath,
  PathCompileContext,
  PathLayoutContext,
  PreparedPathCompilation,
  PreparedPathLayout,
} from './types';

const selections = new WeakMap<PreparedPathLayout, PathSelection>();

type PathPreparation = Required<Pick<PreparedPathCompilation, 'layout' | 'targetMap'>> &
  Pick<PreparedPathCompilation, 'stroke'>;

const requirePathSelection = (layout: PreparedPathLayout, resolution: PathResolution) => {
  const selection = selections.get(layout);
  if (!selection || selection.definition !== resolution.definition)
    throw createContractViolationError('Path layout belongs to a different definition or is not authentic.');
  return selection;
};

/** 仅求宿主占位与目标，标签和描边部件留在同一选择内，绘制阶段不重新布局 */
export const layoutPath = (
  resolution: PathResolution,
  context: PathLayoutContext,
  prepared?: PreparedPathCompilation,
): PathPreparation => {
  const { definition } = resolution;
  if (
    prepared?.emit !== undefined &&
    (prepared.layout === undefined || (prepared.emit === null) !== (prepared.layout === null))
  )
    throw createContractViolationError('Prepared Path emit requires a matching layout.');
  if (prepared?.layout !== undefined) {
    const { layout, targetMap, stroke } = prepared;
    if (targetMap === undefined) throw createContractViolationError('Prepared Path layout requires a targetMap.');
    if (layout !== null) requirePathSelection(layout, resolution);
    return { layout, targetMap, stroke };
  }
  if (prepared?.stroke?.emit?.overall !== undefined && prepared.stroke.layout?.overall === undefined)
    throw createContractViolationError('Prepared stroke output requires its layout.');
  const bound = bindPathTargets(resolution, context, prepared?.targetMap);
  const { targetMap } = bound;
  const host = createPathLayoutContext(bound, context, prepared?.stroke);
  let result: PathDefinitionLayout<unknown> | null;
  let stroke: PreparedPathCompilation['stroke'];
  try {
    const layout = definition.layout as (context: PathDefinitionLayoutContext) => PathDefinitionLayout<unknown> | null;
    result = Reflect.apply(layout, definition, [host.definitionContext]);
  } finally {
    stroke = host.finish();
  }
  if (result === null) return { layout: null, targetMap, stroke };
  const { points: localPoints, outputInput } = guardProviderOutput("Path '" + definition.name + "'", () => {
    const rawPoints = result.boundsPoints;
    if (!('outputInput' in result) || !Array.isArray(rawPoints) || 'resources' in result)
      throw createContractViolationError("Path '" + definition.name + "' must return boundsPoints and outputInput.");
    const points = Array.from(rawPoints, (point, i) =>
      snapshotProviderPosition("Path '" + definition.name + "' bounds point at index " + i, point),
    );
    return { points, outputInput: result.outputInput };
  });
  const { boundsPoints, transforms } = projectPathHostTransforms(bound.canonicalPath, localPoints, context.round);
  for (const point of boundsPoints) Object.freeze(point);
  const layout = Object.freeze({ boundsPoints: Object.freeze(boundsPoints) }) as PreparedPathLayout;
  selections.set(layout, { definition, parts: host.parts, transforms, outputInput });
  return { targetMap, layout, stroke };
};

/** 正式绘制消费同一局部布局，空占位不触发 Definition.emit */
export const compilePath = (
  resolution: PathResolution,
  context: PathCompileContext,
  prepared?: PreparedPathCompilation,
): CompiledPath => {
  const selected = layoutPath(resolution, context, prepared);
  const { layout, targetMap } = selected;
  const style = { shadow: resolution.canonicalPath.shadow };
  if (prepared?.emit !== undefined) return { ...selected, emit: prepared.emit, style };
  if (layout === null) return { ...selected, emit: null, style };
  const bound = bindPathTargets(resolution, context, targetMap);
  const { primitives, stroke } = emitDefinedPath(
    bound,
    context,
    requirePathSelection(layout, resolution),
    selected.stroke,
  );
  return { targetMap, layout, emit: { primitives, boundsPoints: [...layout.boundsPoints] }, stroke, style };
};
