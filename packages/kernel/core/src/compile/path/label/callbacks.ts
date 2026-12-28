import type { PropertyPath } from '@retikz/foundation';

import type {
  InputPathBoundaryLabel,
  InputPathLabel,
  PathDefinitionLabel,
  PathDefinitionLayoutContext,
  ScenePrimitive,
} from '../../../contract';
import {
  createContractViolationError,
  mergePathLabel,
  resolveColorToken,
  resolvePathLabelColors,
  resolvePathLabelContent,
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

/** 仅在布局中测量文字与确定采样位置，保留本次可追溯的声明 */
export const createPathLabelCallbacks = (
  resolution: BoundPathResolution,
  context: PathLayoutContext,
  targetWarn: (code: string, message: string, node?: { irPath?: PropertyPath }) => void,
) => {
  const { scopeDefaults, theme, measureText, round, rootFontSize, lowerTex } = context;
  const { irPath, canonicalPath } = resolution;
  const sources = new WeakMap<object, IRPathLabel>();
  const resolveHostLabelWithWarn = (label: IRPathLabel, warn?: (code: string, message: string) => void) => {
    const rawMaster = scopeDefaults.path?.label?.color ?? canonicalPath.color;
    const labelMaster =
      rawMaster === undefined ? undefined : resolveColorToken(rawMaster, theme.tokens, [...irPath, 'label', 'color']);
    return resolvePathLabelContent(
      resolvePathLabelColors(
        mergePathLabel(label, scopeDefaults.path?.label ?? {}, canonicalPath.color),
        labelMaster,
        theme,
        [...irPath, 'label'],
      ),
      false,
      { rootFontSize, isInlineMathEnabled: lowerTex !== undefined, warn, theme, irPath },
    );
  };
  const resolveHostLabel: PathDefinitionLayoutContext['resolveHostLabel'] = label => {
    const resolved = resolveHostLabelWithWarn(label, targetWarn);
    sources.set(resolved, label);
    return resolved;
  };
  const tex = (path: PropertyPath) => ({
    lowerTex,
    warn: (code: string, message: string) => targetWarn(code, message, { irPath: [...irPath, ...path] }),
  });
  const resolveBoundary = (request: InputPathBoundaryLabel, emitWarnings = true) => {
    const defaults = scopeDefaults.path?.label ?? {};
    const rawMaster = defaults.color ?? canonicalPath.color;
    const labelMaster =
      rawMaster === undefined
        ? undefined
        : resolveColorToken(rawMaster, theme.tokens, [...irPath, ...request.sourcePath, 'color']);
    const styled = resolvePathLabelColors(
      mergePathLabel(request.label, defaults, canonicalPath.color),
      labelMaster,
      theme,
      [...irPath, ...request.sourcePath],
    );
    return resolvePathLabelContent(
      {
        ...styled,
        position: 0,
        side: 'center',
        sloped: false,
        keepUpright: false,
        distance: 0,
        interrupt: false,
        gap: 0,
      },
      false,
      {
        rootFontSize,
        isInlineMathEnabled: lowerTex !== undefined,
        warn: emitWarnings ? tex(request.sourcePath).warn : undefined,
        theme,
        irPath,
      },
    );
  };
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
      const label = resolveBoundary(request);
      const boundary = layoutBoundaryLabel(request, label, { measureText, round, tex: tex(request.sourcePath) });
      return { label, layout: boundary.base, boundary, request };
    });
  const emitLabels = (
    items: ReadonlyArray<LabelPlacement>,
    registerClipPath: PathCompileContext['registerClipPath'],
  ): Array<ScenePrimitive> =>
    items.map(({ layout, label, boundary, source, request, hostIndex }) => {
      const current = request
        ? resolveBoundary(request, false)
        : source
          ? resolveHostLabelWithWarn(source)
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
  return { resolveHostLabel, layoutHostLabels, layoutBoundaryLabels, emitLabels };
};
