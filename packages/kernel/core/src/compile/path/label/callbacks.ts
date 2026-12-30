import type { PropertyPath } from '@retikz/foundation';

import type {
  InputPathBoundaryLabel,
  InputPathLabel,
  PathDefinitionLabel,
  PathDefinitionLayoutContext,
  ScenePrimitive,
} from '../../../contract';
import {
  DEFAULT_BOUNDARY_LABEL,
  createContractViolationError,
  mergePathLabel,
  resolveLazyPathLabelColors,
  resolvePathLabelContent,
  resolveSpacingToken,
} from '../../../resolve';
import type { IRPathLabel } from '../../../schemas';
import type { BoundPathResolution, PathLayoutContext, PathCompileContext } from '../types';
import { layoutBoundaryLabel, placeBoundaryLabel } from './boundary';
import { emitPathLabelContent, placePathLabelContent } from './emit';
import { layoutPathLabel } from './layout';
import type { CompiledPathLabelLayout } from './types';

/** 单个路径标签或边界标签在布局阶段确定的位置与来源记录 */
export type LabelPlacement = {
  layout: CompiledPathLabelLayout;
  label: PathDefinitionLabel;
  boundary?: ReturnType<typeof layoutBoundaryLabel>;
  source?: IRPathLabel;
  request?: InputPathBoundaryLabel;
  hostIndex?: number;
};

type PathLabelResolveContext = Pick<PathLayoutContext, 'theme' | 'lowerTex'>;

/** 按宿主路径默认样式与主题解析单条路径标签 */
const resolveHostPathLabel = (
  resolution: Pick<BoundPathResolution, 'irPath' | 'canonicalPath' | 'labelDefaults'>,
  label: IRPathLabel,
  context: PathLabelResolveContext,
  warn?: (code: string, message: string) => void,
) => {
  const { theme, lowerTex } = context;
  const { irPath, canonicalPath } = resolution;
  const labelPath: PropertyPath = [...irPath, 'label'];
  return resolvePathLabelContent(
    resolveLazyPathLabelColors(
      mergePathLabel(label, resolution.labelDefaults ?? {}, canonicalPath.color),
      resolution.labelDefaults?.color,
      canonicalPath.color,
      theme,
      labelPath,
    ),
    false,
    { isInlineMathEnabled: lowerTex !== undefined, warn, theme, irPath: labelPath },
  );
};

/** 按宿主路径默认样式与主题解析边界标签 */
const resolveBoundaryPathLabel = (
  resolution: Pick<BoundPathResolution, 'irPath' | 'canonicalPath' | 'labelDefaults'>,
  request: InputPathBoundaryLabel,
  context: PathLabelResolveContext,
  warn?: (code: string, message: string) => void,
) => {
  const { theme, lowerTex } = context;
  const { irPath, canonicalPath } = resolution;
  const defaults = resolution.labelDefaults ?? {};
  const labelPath: PropertyPath = [...irPath, ...request.sourcePath];
  const styled = resolveLazyPathLabelColors(
    mergePathLabel(request.label, defaults, canonicalPath.color),
    defaults.color,
    canonicalPath.color,
    theme,
    labelPath,
  );
  const rawDistance = request.label.distance ?? defaults.distance;
  const distance =
    rawDistance === undefined
      ? DEFAULT_BOUNDARY_LABEL.distance
      : resolveSpacingToken(rawDistance, theme.tokens.spacing, [...labelPath, 'distance']);
  return resolvePathLabelContent(
    {
      ...styled,
      position: 0,
      side: 'center',
      sloped: false,
      keepUpright: false,
      distance,
      interrupt: false,
      gap: 0,
    },
    false,
    { isInlineMathEnabled: lowerTex !== undefined, warn, theme, irPath: labelPath },
  );
};

/** 仅在布局中测量文字与确定采样位置，保留本次可追溯的声明 */
export const createPathLabelCallbacks = (
  resolution: BoundPathResolution,
  context: Pick<PathLayoutContext, 'theme' | 'measureText' | 'round' | 'lowerTex'>,
  targetWarn: (code: string, message: string, node?: { irPath?: PropertyPath }) => void,
) => {
  const { measureText, round, lowerTex } = context;
  const { irPath, canonicalPath } = resolution;
  const sources = new WeakMap<object, IRPathLabel>();
  const resolveHostLabel: PathDefinitionLayoutContext['resolveHostLabel'] = label => {
    const resolved = resolveHostPathLabel(resolution, label, context, targetWarn);
    sources.set(resolved, label);
    return resolved;
  };
  const tex = (path: PropertyPath) => ({
    lowerTex,
    warn: (code: string, message: string) => targetWarn(code, message, { irPath: [...irPath, ...path] }),
  });
  const layoutHostLabels = (input: InputPathLabel): Array<LabelPlacement> => {
    if (input.samples.length !== input.labels.length) {
      throw createContractViolationError(
        `Path host labels count (${input.labels.length}) must match samples count (${input.samples.length}).`,
      );
    }
    return input.labels.map((value, index) => {
      const sample = input.samples[index];
      const label = { ...value, interrupt: false, gap: 0 };
      const hostIndex = canonicalPath.label?.findIndex(source => source === value);
      return {
        label,
        layout: layoutPathLabel(label, sample, {
          measureText,
          round,
          placement: { sideOffset: sample.sideOffset },
          tex: tex([...input.sourcePath, index]),
        }),
        source: sources.get(value),
        hostIndex,
      };
    });
  };
  const layoutBoundaryLabels = (requests: ReadonlyArray<InputPathBoundaryLabel>): Array<LabelPlacement> =>
    requests.map(request => {
      const label = resolveBoundaryPathLabel(resolution, request, context, tex(request.sourcePath).warn);
      const boundary = layoutBoundaryLabel(request, label, { measureText, round, tex: tex(request.sourcePath) });
      return { label, layout: boundary.base, boundary, request };
    });
  return { resolveHostLabel, layoutHostLabels, layoutBoundaryLabels };
};

/** 依据布局期记录的标签位置直接发射图元，不依赖目标视图或文本测量器 */
export const emitPathHostLabels = (
  resolution: Pick<BoundPathResolution, 'irPath' | 'canonicalPath' | 'labelDefaults'>,
  items: ReadonlyArray<LabelPlacement>,
  context: Pick<PathCompileContext, 'theme' | 'round' | 'lowerTex' | 'registerClipPath'>,
): Array<ScenePrimitive> => {
  const { canonicalPath } = resolution;
  const { round, registerClipPath } = context;
  return items.map(({ layout, label, boundary, source, request, hostIndex }) => {
    const current = request
      ? resolveBoundaryPathLabel(resolution, request, context)
      : source
        ? resolveHostPathLabel(resolution, source, context)
        : hostIndex !== undefined && hostIndex >= 0
          ? canonicalPath.label![hostIndex]
          : label;
    const primitive = placePathLabelContent(
      emitPathLabelContent(current, layout.block, canonicalPath.opacity, registerClipPath, round),
      layout,
      round,
    );
    if (!boundary) return primitive;
    const group = placeBoundaryLabel(boundary, primitive, round);
    if (canonicalPath.meta !== undefined) group.meta = canonicalPath.meta;
    return group;
  });
};
