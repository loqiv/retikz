import type { PropertyPath } from '@retikz/foundation';

import type { PathLayoutPart, PathDefinitionLayoutContext, Transform, AnyPathDefinition } from '../../../contract';
import type { StrokePathResolution } from '../../../resolve';
import {
  EMPTY_STYLE_DEFAULTS,
  createContractViolationError,
  resolvePath,
  resolveStrokePathProviders,
} from '../../../resolve';
import type { IRPathBase, IRStep, IRPosition } from '../../../schemas';
import { createPathLabelCallbacks } from '../label';
import type { LabelPlacement } from '../label';
import { lowerStrokePathGeometry, layoutStrokePath, projectPathHostTransforms } from '../stroke';
import type { PreparedStrokePathCompilation, StrokePathLayout } from '../stroke';
import { bindPathTargets, createPathTargetView } from '../target';
import type { BoundPathResolution, PathLayoutContext } from '../types';

type StrokePart = {
  kind: 'stroke';
  layout: StrokePathLayout;
  source: BoundPathResolution & StrokePathResolution;
  derived: boolean;
  transforms: Array<Transform>;
};

type Part = StrokePart | { kind: 'labels'; items: Array<LabelPlacement> };

/** 布局阶段登记的不透明部件句柄到内部布局数据的映射 */
export type PartTable = Map<PathLayoutPart<'stroke' | 'labels'>, Part>;

/** 经 `layoutPath` 冻结并交由 `emitDefinedPath` 消费的局部路径选择 */
export type PathSelection = {
  definition: AnyPathDefinition;
  parts: PartTable;
  transforms: Array<Transform>;
  outputInput: unknown;
};

/** 按路径定义契约解析暴露给自定义 PathDefinition 的路径视图 */
export const resolveExposedPath = (resolution: BoundPathResolution) =>
  resolution.definitionPath === undefined
    ? resolution.canonicalPath
    : resolution.canonicalPath.children === undefined
      ? resolution.definitionPath
      : { ...resolution.definitionPath, children: resolution.canonicalPath.children };

/** 创建路径布局阶段使用的目标解析、描边绑定与标签服务 */
const createPathLayoutServices = (resolution: BoundPathResolution, context: PathLayoutContext) => {
  const {
    scopeChain,
    scopeDefaults,
    theme,
    targetResolver,
    onWarn,
    boundaryStore,
    resolveTransform,
    lowerTex,
    registries,
    round,
    measureText,
  } = context;
  const { irPath, targetMap } = resolution;
  const targetWarn = (code: string, message: string, node?: { irPath?: PropertyPath }): void =>
    onWarn({ code, message, path: node?.irPath ?? irPath });
  const pathContext = {
    isInlineMathEnabled: lowerTex !== undefined,
    warn: targetWarn,
    theme,
    ...registries,
    round,
    irPath,
  };
  const targetView = createPathTargetView(targetMap, targetWarn, boundaryStore, resolveTransform);
  const resolveAndBindPath = (path: IRPathBase, withScopeDefaults = true) =>
    bindPathTargets(
      resolvePath(
        path,
        withScopeDefaults ? { ...pathContext, scopeDefaults } : { ...pathContext, scopeDefaults: EMPTY_STYLE_DEFAULTS },
      ),
      {
        scopeChain,
        targetResolver,
      },
    );
  const resolveStrokePath = (source: BoundPathResolution) =>
    source.stroke === undefined
      ? resolveStrokePathProviders(source, pathContext)
      : { ...source, stroke: source.stroke };
  const buildStrokeLayoutContext = (source: BoundPathResolution) => ({
    targetView:
      source.targetMap === targetMap
        ? targetView
        : createPathTargetView(source.targetMap, targetWarn, boundaryStore, resolveTransform),
    round,
    measureText,
    options: { onWarn, scopeChain, lowerTex },
  });
  const labels = createPathLabelCallbacks(resolution, context, targetWarn);
  return { resolveAndBindPath, resolveStrokePath, buildStrokeLayoutContext, labels };
};

/** 局部求值只存几何事实、关联输入与引用，不能携带正式登记或绘制能力 */
export const createPathLayoutContext = (
  resolution: BoundPathResolution,
  context: PathLayoutContext,
  prepared?: PreparedStrokePathCompilation,
) => {
  const { canonicalPath } = resolution;
  const { round } = context;
  const { resolveAndBindPath, resolveStrokePath, buildStrokeLayoutContext, labels } = createPathLayoutServices(
    resolution,
    context,
  );
  const parts: PartTable = new Map();
  let current: PathLayoutPart<'stroke'> | null | undefined;
  let stroke: PreparedStrokePathCompilation | undefined;
  let active = true;
  const assertActive = () => {
    if (!active) throw createContractViolationError('Expired Path layout context.');
  };
  const add = <TKind extends Part['kind']>(value: Part & { kind: TKind }, points: ReadonlyArray<IRPosition>) => {
    const boundsPoints = Object.freeze(points.map(([x, y]): IRPosition => Object.freeze([x, y]) as IRPosition));
    const part = Object.freeze({ boundsPoints }) as PathLayoutPart<TKind>;
    parts.set(part, value);
    return part;
  };
  const layoutStroke = (source?: IRPathBase) => {
    assertActive();
    if (source === undefined && current !== undefined) return current;
    const bound = resolveStrokePath(source === undefined ? resolution : resolveAndBindPath(source));
    const layout = layoutStrokePath(
      bound,
      buildStrokeLayoutContext(bound),
      source === undefined ? prepared?.layout : undefined,
    );
    const derived = source !== undefined;
    let part: PathLayoutPart<'stroke'> | null = null;
    if (layout.overall !== null) {
      const { boundsPoints, transforms } = derived
        ? projectPathHostTransforms(bound.canonicalPath, layout.overall.boundsPoints, round)
        : { boundsPoints: layout.overall.boundsPoints, transforms: [] };
      part = add({ kind: 'stroke', source: bound, layout: layout.overall, derived, transforms }, boundsPoints);
    }
    if (!derived) {
      current = part;
      stroke = { layout, emit: prepared?.emit };
    }
    return part;
  };
  const addLabels = (items: Array<LabelPlacement>) =>
    add(
      { kind: 'labels', items },
      items.flatMap(item => item.boundary?.boundsPoints ?? item.layout.boundsPoints),
    );
  const materializePath = (input?: { children?: ReadonlyArray<IRStep> }) => {
    assertActive();
    const base =
      input?.children === undefined
        ? resolution
        : resolveAndBindPath(
            {
              type: 'path',
              kind: 'stroke',
              children: input.children.map(step => ('label' in step ? { ...step, label: undefined } : step)),
            },
            false,
          );
    const emittedResolution = {
      ...base,
      canonicalPath: {
        ...base.canonicalPath,
        children: base.canonicalPath.children?.map(step => ('label' in step ? { ...step, label: undefined } : step)),
        label: undefined,
        marks: undefined,
        fill: undefined,
        stroke: undefined,
        strokeWidth: 1,
        cornerRadius: input?.children === undefined ? base.canonicalPath.cornerRadius : undefined,
        rotate: undefined,
        scale: undefined,
      },
    };
    const geometry = lowerStrokePathGeometry(emittedResolution, buildStrokeLayoutContext(emittedResolution));

    return geometry?.commands ?? [];
  };

  const { strokeWidth, isStrokeEnabled, lineCap, lineJoin, dashPattern, dashOffset } = canonicalPath;
  const exposedPath = resolveExposedPath(resolution);
  const definitionContext: PathDefinitionLayoutContext = {
    get path() {
      assertActive();
      return exposedPath;
    },
    get strokeGeometry() {
      assertActive();
      return { strokeWidth, isStrokeEnabled, lineCap, lineJoin, dashPattern, dashOffset };
    },
    round: value => {
      assertActive();
      return round(value);
    },
    layoutStroke,
    materializePath,
    resolveHostLabel: label => {
      assertActive();
      return labels.resolveHostLabel(label);
    },
    layoutHostLabels: input => {
      assertActive();
      return addLabels(labels.layoutHostLabels(input));
    },
    layoutBoundaryLabels: input => {
      assertActive();
      return addLabels(labels.layoutBoundaryLabels(input));
    },
  };
  return {
    definitionContext,
    parts,
    finish: () => {
      active = false;
      return stroke;
    },
  };
};
